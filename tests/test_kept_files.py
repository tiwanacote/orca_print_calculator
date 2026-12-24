"""Sheet designs and row photos kept in the plugin's storage (put_file, get_file, delete_file).
Run: python3 -m unittest discover tests"""
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "orca_print_calculator"))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import core  # noqa: E402
from test_host import HostCase  # noqa: E402

DAY = 24 * 3600


class KeptFiles(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def code(self, fn, *args):
        with self.assertRaises(core.CoreError) as ctx:
            fn(self.root, *args)
        return ctx.exception.code

    def test_round_trip_and_delete(self):
        core.put_kept(self.root, "template", "t-abcdef1", "<p>Garantía €</p>")
        self.assertEqual((self.root / "templates" / "t-abcdef1.html").read_text("utf-8"), "<p>Garantía €</p>")
        self.assertEqual(core.get_kept(self.root, "template", "t-abcdef1"), "<p>Garantía €</p>")
        core.delete_kept(self.root, "template", "t-abcdef1")
        core.delete_kept(self.root, "template", "t-abcdef1")  # already gone is fine
        self.assertEqual(self.code(core.get_kept, "template", "t-abcdef1"), "missing")

    def test_a_bom_added_by_notepad_is_not_content(self):
        core.put_kept(self.root, "template", "t-abcdef1", "x")
        (self.root / "templates" / "t-abcdef1.html").write_bytes(b"\xef\xbb\xbf<p>hi</p>")
        self.assertEqual(core.get_kept(self.root, "template", "t-abcdef1"), "<p>hi</p>")

    def test_only_known_kinds_and_plain_ids(self):
        bad_ids = ("", "short", "../../../etc", "..%2f..%2fabcd", "a/b/c/d/e/f", "a\\b\\c\\d\\e", "ABCDEFGH", "abcdefg.html",
                   "abcdefgh\x00", "abcdefgh\n", "a" * 65, None, 5)
        for fn, extra in ((core.put_kept, ("x",)), (core.get_kept, ()), (core.delete_kept, ())):
            for bad in bad_ids:
                self.assertEqual(self.code(fn, "photo", bad, *extra), "bad_name", repr(bad))
            for kind in ("settings", "", "../x"):
                self.assertEqual(self.code(fn, kind, "abcdefgh", *extra), "bad_name", repr(kind))
        self.assertEqual(list(self.root.iterdir()), [])

    def test_size_caps_hold_for_writes_and_for_files_changed_on_disk(self):
        for kind, (folder, ext, cap) in core.KEPT_FILES.items():
            self.assertEqual(self.code(core.put_kept, kind, "abcdefgh", "a" * (cap + 1)), "too_large")
            self.assertFalse((self.root / folder).exists())
            core.put_kept(self.root, kind, "abcdefgh", "a" * cap)
            (self.root / folder / ("abcdefgh" + ext)).write_bytes(b"a" * (cap + 1))
            self.assertEqual(self.code(core.get_kept, kind, "abcdefgh"), "too_large")

    def test_text_only_and_a_lone_surrogate_does_not_break_the_save(self):
        self.assertEqual(self.code(core.put_kept, "template", "abcdefgh", b"bytes"), "bad_text")
        core.put_kept(self.root, "template", "abcdefgh", "a\ud800b")
        self.assertEqual(core.get_kept(self.root, "template", "abcdefgh"), "a?b")

    @unittest.skipIf(os.name == "nt", "symlinks need privileges on Windows")
    def test_symlinks_are_refused(self):
        with tempfile.TemporaryDirectory() as elsewhere:
            victim = Path(elsewhere) / "abcdefgh.html"
            victim.write_text("keep", "utf-8")
            os.symlink(elsewhere, self.root / "templates")
            for fn, extra in ((core.put_kept, ("x",)), (core.get_kept, ()), (core.delete_kept, ())):
                self.assertEqual(self.code(fn, "template", "abcdefgh", *extra), "denied")
            (self.root / "photos").mkdir()
            os.symlink(victim, self.root / "photos" / "abcdefgh.txt")
            for fn, extra in ((core.put_kept, ("x",)), (core.get_kept, ()), (core.delete_kept, ())):
                self.assertEqual(self.code(fn, "photo", "abcdefgh", *extra), "denied")
            self.assertEqual(victim.read_text("utf-8"), "keep")


class PrunePhotos(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def photo(self, file_id, age_days):
        core.put_kept(self.root, "photo", file_id, "data:,")
        path = self.root / "photos" / (file_id + ".txt")
        os.utime(path, (1_000_000_000 - age_days * DAY,) * 2)
        return path

    def test_only_old_photos_no_quote_names_go(self):
        used, damaged = self.photo("used-0001", 400), self.photo("used-0002", 400)
        old, fresh = self.photo("free-0001", 31), self.photo("free-0002", 29)
        stray = self.root / "photos" / "notes.md"
        stray.write_text("mine", "utf-8")
        os.utime(stray, (0, 0))
        quotes = [{"id": "q1", "details": {"rows": {"0": {"photo": "used-0001"}}}},
                  {"details": ["any shape", {"x": "used-0002"}]}, {"id": "q2"}, "junk", None]
        self.assertEqual(core.prune_photos(self.root, quotes, now=1_000_000_000), 1)
        self.assertFalse(old.exists())
        for path in (used, damaged, fresh, stray):
            self.assertTrue(path.exists(), path)

    def test_no_folder_is_nothing_to_do(self):
        self.assertEqual(core.prune_photos(self.root, []), 0)


class KeptFileCommands(HostCase):
    def test_put_get_delete(self):
        self.assertTrue(self.cmd("put_file", {"kind": "template", "id": "t-abcdef1", "text": "<p>hi</p>"})["ok"])
        self.assertEqual(self.cmd("get_file", {"kind": "template", "id": "t-abcdef1"})["data"], {"text": "<p>hi</p>"})
        self.assertTrue(self.cmd("delete_file", {"kind": "template", "id": "t-abcdef1"})["ok"])
        self.assertEqual(self.cmd("get_file", {"kind": "template", "id": "t-abcdef1"})["error"], "missing")

    def test_bad_requests(self):
        self.assertEqual(self.cmd("put_file", {"kind": "photo", "id": "abcdefgh"})["error"], "bad_args")
        self.assertEqual(self.cmd("get_file", {"kind": "photo"})["error"], "bad_args")
        self.assertEqual(self.cmd("get_file", {"kind": "photo", "id": "../../settings"})["error"], "bad_name")

    def test_unused_photos_go_when_the_quotes_were_read_and_only_once(self):
        root = Path(self.orca.storage_dir)
        self.cmd("put_file", {"kind": "photo", "id": "free-0001", "text": "data:,"})
        path = root / "photos" / "free-0001.txt"
        os.utime(path, (0, 0))
        self.cmd("get_state")  # no quotes.json yet: nothing proves the photo is unused
        self.assertTrue(path.exists())
        self.cmd("save_quotes", {"quotes": [], "base": []})
        self.cmd("get_state")
        self.assertFalse(path.exists())


del HostCase  # imported for its helpers: its own tests run in test_host


if __name__ == "__main__":
    unittest.main()
