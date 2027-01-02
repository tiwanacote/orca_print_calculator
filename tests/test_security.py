"""Regression tests for the T3.5 security review (core.py). Each mirrors a PoC from the review.
Run: python3 -m unittest discover tests"""
import ast
import io
import json
import os
import struct
import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "orca_print_calculator"))

import core  # noqa: E402

FIX = Path(__file__).resolve().parent / "fixtures"


class NoNetwork(unittest.TestCase):
    """The plugin asks for no network permission, so it must not be able to need one: no module that opens a connection, and no
    thread or program of its own that could."""
    def test_nothing_that_connects_is_imported_or_started(self):
        barred = {"http", "urllib", "socket", "ssl", "ftplib", "smtplib", "asyncio", "socketserver", "xmlrpc", "subprocess", "multiprocessing"}
        for path in sorted((Path(core.__file__).parent).glob("*.py")):
            tree = ast.parse(path.read_text("utf-8"))
            names = {a.name.split(".")[0] for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names}
            names |= {(n.module or "").split(".")[0] for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)}
            self.assertEqual(names & barred, set(), path.name)
            self.assertNotIn("Thread", {n.attr for n in ast.walk(tree) if isinstance(n, ast.Attribute)}, path.name)


class StoreCaps(unittest.TestCase):  # M3, L3
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "quotes.json"

    def test_load_cap_larger_than_save_cap(self):
        self.assertGreater(core.STORE_LOAD_CAP, core.STORE_SAVE_CAP)

    def test_file_at_save_cap_round_trips(self):
        empty = len(json.dumps({"a": ""}, ensure_ascii=False, indent=2).encode())
        obj = {"a": "x" * (core.STORE_SAVE_CAP - empty)}
        core.save_json(self.path, obj)
        self.assertEqual(self.path.stat().st_size, core.STORE_SAVE_CAP)
        self.assertEqual(core.load_json(self.path, None), obj)

    def test_over_cap_refused_and_existing_file_untouched(self):
        core.save_json(self.path, [{"id": "old"}])
        before = self.path.read_bytes()
        with self.assertRaises(core.CoreError) as ctx:
            core.save_json(self.path, [{"note": "x" * core.STORE_SAVE_CAP}])
        self.assertEqual(ctx.exception.code, "too_large")
        self.assertEqual(self.path.read_bytes(), before)
        self.assertEqual(sorted(p.name for p in self.path.parent.iterdir()), ["quotes.json"])

    def test_depth_bomb_set_aside(self):
        self.path.write_bytes(b"[" * 200000 + b"]" * 200000)
        self.assertEqual(core.load_json(self.path, {"d": 1}), {"d": 1})
        self.assertFalse(self.path.exists())
        self.assertTrue(any(p.name.startswith("quotes.json.corrupt-") for p in self.path.parent.iterdir()))


def zip_bytes(flag=None, method=None, corrupt=False):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("Metadata/slice_info.config", "<config><plate/></config>" * 50)
    raw = bytearray(buf.getvalue())
    cd = raw.rfind(b"PK\x01\x02")
    if flag:
        raw[6:8] = struct.pack("<H", flag)
        raw[cd + 8:cd + 10] = struct.pack("<H", flag)
    if method:
        raw[8:10] = struct.pack("<H", method)
        raw[cd + 10:cd + 12] = struct.pack("<H", method)
    if corrupt:
        raw[40:60] = b"\xff" * 20
    return bytes(raw)


class ZipHardening(unittest.TestCase):  # L1, L2
    def test_odd_zips_are_bad_zip(self):
        for label, data in [("encrypted", zip_bytes(flag=1)), ("method 99", zip_bytes(method=99)),
                            ("corrupt deflate", zip_bytes(corrupt=True)), ("bz2", zip_bytes(method=12))]:
            with self.subTest(label), self.assertRaises(core.CoreError) as ctx:
                core.read_sliced_3mf(data)
            self.assertEqual(ctx.exception.code, "bad_zip")

    def test_too_many_entries_rejected_fast(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
            for i in range(core.ZIP_ENTRY_CAP + 1):
                z.writestr("e%d" % i, b"")
            z.writestr("Metadata/slice_info.config", "<config><plate/></config>")
        t0 = time.monotonic()
        with self.assertRaises(core.CoreError) as ctx:
            core.read_sliced_3mf(buf.getvalue())
        self.assertEqual(ctx.exception.code, "bad_zip")
        self.assertLess(time.monotonic() - t0, 0.2)

    def test_read_once_returns_plates_and_fields(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            z.writestr("Metadata/slice_info.config", (FIX / "synthetic_slice_info.xml").read_text("utf-8"))
            z.writestr("Metadata/project_settings.config", json.dumps({"filament_settings_id": ["A", "B"]}))
        plates, fields = core.read_sliced_3mf(buf.getvalue())
        self.assertEqual([p["prediction"] for p in plates], [4180, 600])
        self.assertEqual(fields["filament_presets"], ["A", "B"])


class ExportNames(unittest.TestCase):  # L4, L11
    def test_windows_device_names_with_extra_dots(self):
        for name in ("CON.tar.html", "nul.csv.html", "com1.x.html", "con.html", "LPT9.a.b.csv"):
            safe = core.safe_export_name(name)
            self.assertTrue(safe.startswith("_"), safe)
        self.assertEqual(core.safe_export_name("console.html"), "console.html")

    @unittest.skipIf(os.name == "nt", "symlinks need privileges on Windows")
    def test_symlinked_exports_dir_refused(self):
        with tempfile.TemporaryDirectory() as root, tempfile.TemporaryDirectory() as elsewhere:
            os.symlink(elsewhere, os.path.join(root, core.EXPORT_DIR))
            with self.assertRaises(core.CoreError) as ctx:
                core.write_export(root, "q.html", "x")
            self.assertEqual(ctx.exception.code, "denied")
            self.assertEqual(os.listdir(elsewhere), [])


if __name__ == "__main__":
    unittest.main()
