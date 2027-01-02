"""Contract fixtures from the REAL Python host (fake `orca`, tests/fakes.py) for ui/tests/contract.test.ts.

Each scenario is a list of steps. A step is what reached the host (`in`: a page message, or
`{"lifecycle": <event>, ...}`) and every message the host posted back (`out`), in order. The UI suite
replays them through the real bridge and store. Output is deterministic (fixed clock, scrubbed paths).

    python3 scripts/gen_contract.py          # rewrite tests/contract/*.json
    python3 scripts/gen_contract.py --check  # exit 1 when the committed files differ
"""

import base64
import io
import json
import logging
import shutil
import sys
import tempfile
import threading
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "tests" / "contract"
FIX = ROOT / "tests" / "fixtures"
sys.path.insert(0, str(ROOT / "tests"))

from fakes import LifecycleEvent as LE, LifecycleEvtCode as Code, Preset, ctx, install_orca, model_object, load_plugin  # noqa: E402

NOW = "2026-11-10T12:00:00Z"
STORAGE = "/orca-data/orca_plugins/plugin_data/orca_print_calculator"  # stands in for the temp storage dir
TEMP = "/orca-temp"  # stands in for the temp G-code dir
INPUTS = OUT / "inputs"


def sliced_3mf(slice_info=None, project=None):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        if slice_info is not None:
            z.writestr("Metadata/slice_info.config", slice_info)
        if project is not None:
            z.writestr("Metadata/project_settings.config", json.dumps(project))
        z.writestr("3D/3dmodel.model", "<model/>")
    return buf.getvalue()


def import_3mf():
    """A small `.gcode.3mf` as Orca's "Export all sliced file" writes it (slice_info + project settings)."""
    project = {"filament_settings_id": ["Bambu PLA Basic @BBL X1C", "Generic PETG"], "filament_cost": ["25.5", "0"],
               "filament_notes": ["Spoolman filament 7", ""], "filament_colour": ["#FF0000", "#00FF00"],
               "filament_type": ["PLA", "PETG"], "printer_model": "Bambu Lab X1 Carbon",
               "curr_bed_type": "Cool Plate", "cool_plate_temp_initial_layer": ["35", "60"]}
    return sliced_3mf((FIX / "synthetic_slice_info.xml").read_text("utf-8"), project)


def b64(data):
    return base64.b64encode(data).decode()


class Run:
    """One fresh host + fake orca. `steps` records what went in and everything the host posted."""

    def __init__(self, saved=False):
        self.orca = install_orca()
        self.storage = Path(self.orca.storage_dir)
        self.datadir = self.storage.parents[2]
        self.tmp = Path(tempfile.mkdtemp())
        if saved:
            shutil.copy(INPUTS / "settings.json", self.storage / "settings.json")
            shutil.copy(INPUTS / "quotes.json", self.storage / "quotes.json")
        self.pkg = load_plugin(ROOT / "src")
        self.host = self.pkg.host
        self.host._now = lambda: NOW
        self.host.TEMP_MODEL_DIR = str(self.tmp)  # stands in for Orca's temp model tree
        self.page = self.pkg.CalculatorPage()
        self.page.on_load()
        self.steps = []
        self.seen = 0

    def close(self):
        log = logging.getLogger("orca_print_calculator")
        for h in list(log.handlers):
            h.close()
            log.removeHandler(h)
        shutil.rmtree(self.tmp, ignore_errors=True)
        shutil.rmtree(self.storage.parents[3], ignore_errors=True)

    def record(self, inbound):
        out = self.page.posted[self.seen:]
        self.seen = len(self.page.posted)
        self.steps.append({"in": inbound, "out": out})
        return out

    def send(self, msg):
        self.page.on_message(msg)
        return self.record(msg)

    def cmd(self, cmd, args=None, id=1):
        return self.send({"type": "cmd", "id": id, "cmd": cmd, "args": {} if args is None else args})

    def lifecycle(self, event, **kw):
        self.page.on_lifecycle_event(event, ctx(**kw))
        return self.record({"lifecycle": event.name, **{k: getattr(v, "name", v) for k, v in kw.items()}})

    def slice(self, plate, head, tail, text=None):
        """UI-thread PlateSelected when the plate changes, worker-thread SliceStarted and GCodeExportFinished, then UI-thread
        SlicingJobComplete (docs/spike.md §2). `head`/`tail` name fixture files; `text` instead writes that G-code verbatim.
        PlateSelected and SliceStarted carry nothing the page sees, so they are not recorded."""
        if self.orca.state["plate"] != plate:
            self.orca.state["plate"] = plate
            self.page.on_lifecycle_event(LE.PlateSelected, ctx(index=plate))
        worker = threading.Thread(target=self.page.on_lifecycle_event, args=(LE.SliceStarted, ctx()))
        worker.start()
        worker.join()
        path = self.tmp / (".%d.0.gcode" % plate)
        if text is None:
            path.write_bytes((FIX / head).read_bytes() + b"\n" * 10000 + (FIX / tail).read_bytes())
        else:
            path.write_text(text, "utf-8")
        t = threading.Thread(target=self.page.on_lifecycle_event, args=(LE.GCodeExportFinished, ctx(msg=str(path))))
        t.start()
        t.join()
        self.record({"lifecycle": "GCodeExportFinished", "plate": plate, "gcode": [head, tail] if text is None else text})
        return self.lifecycle(LE.SlicingJobComplete, code=Code.Ok)

    def result(self):
        text = json.dumps(self.steps, default=str, ensure_ascii=False)
        text = text.replace(str(self.storage), STORAGE).replace(str(self.datadir), STORAGE.split("/orca_plugins")[0])
        text = text.replace(str(self.tmp), TEMP)
        if self.orca.violations:
            raise SystemExit("orca called off the UI thread: %s" % self.orca.violations)
        return json.loads(text)


U1_P1 = ("snapmaker_u1_temp_plate1.head.txt", "snapmaker_u1_temp_plate1.tail.txt")
U1_5H = ("snapmaker_u1_export_5h.head.txt", "snapmaker_u1_export_5h.tail.txt")
BBL = ("synthetic_bbl_head.txt", "synthetic_bbl_tail.txt")


def scenario(fn, **kw):
    run = Run(**kw)
    try:
        fn(run)
        return run.result()
    finally:
        run.close()


def first_run(r):
    r.send({"type": "ready"})
    r.cmd("get_state")


def unreadable_quotes(r):
    """quotes.json corrupt and impossible to set aside: get_state still loads, flags it, and saves are refused."""
    from unittest import mock
    shutil.copy(INPUTS / "settings.json", r.storage / "settings.json")
    (r.storage / "quotes.json").write_text("{not json", "utf-8")
    with mock.patch("os.replace", side_effect=PermissionError("locked")):
        r.cmd("get_state")
    r.cmd("save_quotes", {"quotes": []}, id=2)


def saved_files(r):
    r.send({"type": "ready"})
    r.cmd("get_state")
    settings = json.loads((INPUTS / "settings.json").read_text("utf-8"))
    r.cmd("save_settings", {"settings": {**settings, "language": "en"}}, id=2)
    r.cmd("get_state", id=3)


def slice_single(r):
    r.cmd("get_state")
    r.slice(0, *U1_P1)


def slice_all(r):
    """Three plates, one job per plate; then stale, delete, preset change, project open."""
    r.cmd("get_state")
    for plate, files in enumerate((U1_P1, U1_5H, U1_P1)):
        r.slice(plate, *files)
    r.cmd("get_state", id=2)
    r.lifecycle(LE.ObjectTransformed, msg="moved")
    r.lifecycle(LE.ObjectChanged, msg="geometry")  # already stale: nothing posted
    r.slice(1, *U1_5H)  # re-slice clears stale on that plate only
    r.lifecycle(LE.PlateDeleted, index=1)
    r.orca.state["printer"] = {"printer_model": "Bambu Lab X1 Carbon", "printer_vendor": "BBL"}
    r.lifecycle(LE.PresetSelected, msg="printer", name="Bambu Lab X1 Carbon 0.4 nozzle")
    r.lifecycle(LE.PlateCreated)  # no move/reorder event exists: a new plate flags everything stale
    r.orca.state["project"] = "/example/user/Projects/Gridfinity bins.3mf"
    r.lifecycle(LE.ProjectOpened)
    r.lifecycle(LE.ProjectClosed)


def slice_parts(r):
    """Pieces on each plate: one part repeated, a mixed plate, then a plate whose pieces could not be counted. The shape
    of the mixed one, for its picture."""
    r.cmd("get_state")
    r.orca.state["objects"] = [model_object("Assembly", [0] * 12 + [1] * 4, volume=8200.0),
                               model_object("Lid.stl", [1, 1], volume=2050.0), model_object("Lid.stl 2", [1], volume=2050.0),
                               model_object("Unrelated", [2])]
    for plate in range(3):
        r.slice(plate, *U1_P1)
    r.cmd("plate_shape", {"id": "2"})
    r.cmd("plate_shape", {"id": "gone"})


def slice_bambu(r):
    r.orca.state["printer"] = {"printer_model": "Bambu Lab X1 Carbon", "printer_vendor": "BBL"}
    r.cmd("get_state")
    r.slice(0, *BBL)
    # G-code with no time line and no [g] series: seconds and grams must arrive as null, never 0
    r.slice(1, None, None, text="; generated by a post-processor\nG1 X0\n; filament used [mm] = 120.50\n")


def slice_no_consumption(r):
    """Time without usable filament data: never free material. Missing, confirmed zero, a total with no per-slot split, known."""
    r.cmd("get_state")
    time_line = "; estimated printing time (normal mode) = 1h 0m 0s\n"
    r.slice(0, None, None, text=time_line)
    r.slice(1, None, None, text="; filament used [g] = 0.00, 0.00\n" + time_line)
    r.slice(2, None, None, text="; total filament used [g] = 12.50\n" + time_line)
    r.slice(3, None, None, text="; filament used [g] = 4.20, 0.00\n" + time_line)


def slice_integrity(r):
    time_line = "; estimated printing time (normal mode) = 1h\n"
    for grams in ("10, unreadable", "10, 90", "10", "10, 89.99", "10, 89.98"):
        r.slice(0, None, None, text=time_line + f"; filament used [g] = {grams}\n; total filament used [g] = 100\n"
                                   "; filament_settings_id = A;B\n; filament_cost = 20,20\n")
    r.orca.state["filaments"] = [Preset("Budget PLA (#3)", {"filament_cost": "10", "filament_notes": "Spoolman filament 3"})]
    for cost in (100, 0):
        r.slice(0, None, None, text=time_line + "; filament used [g] = 100\n; filament_settings_id = Premium PETG\n"
                                   f"; filament_type = PETG\n; filament_notes = \n; filament_cost = {cost}\n")
    for i, rows in enumerate((
        '<filament id="1" used_g="0" used_m="0"/><filament id="2" used_g="bad"/>',
        '<filament id="1" used_g="0" used_m="0"/><filament id="2" used_g="0"/>',
        '<filament id="1" used_g="100" type="PLA"/><filament id="2" used_g="100" type="PETG"/>',
    )):
        data = sliced_3mf(f'<config><plate><metadata key="prediction" value="3600"/>{rows}</plate></config>')
        r.page.on_message({"type": "cmd", "id": i, "cmd": "import_sliced", "args": {"name": "sample.3mf", "b64": b64(data)}})
        r.record({"type": "cmd", "id": i, "cmd": "import_sliced", "args": {"name": "sample.3mf", "rows": rows}})
    r.orca.state["filaments"] = [Preset("House PETG", {"filament_cost": "24", "filament_notes": "Spoolman filament 3"})]
    for fields in ("; filament_cost = 100\n; filament_notes = \n", ""):
        r.slice(0, None, None, text=time_line + "; filament used [g] = 100\n; filament_settings_id = House PETG\n" + fields)


def import_sliced(r):
    big = "<config>" + " " * (5 * 1024 * 1024) + "</config>"
    cases = [
        ("desk.gcode.3mf", b64(import_3mf())),
        ("x.gcode.3mf", b64(b"not a zip")),
        ("plain.3mf", b64(sliced_3mf(project={}))),
        ("x.gcode.3mf", "A" * (r.host.B64_CAP + 4)),
        ("x.gcode.3mf", "@@@not base64"),
        ("x.gcode.3mf", b64(sliced_3mf("<config><plate>"))),
        ("x.gcode.3mf", b64(sliced_3mf(big))),
    ]
    for i, (name, data) in enumerate(cases, start=1):
        r.page.on_message({"type": "cmd", "id": i, "cmd": "import_sliced", "args": {"name": name, "b64": data}})
        # inputs are big; the fixture keeps a short stand-in for b64
        r.record({"type": "cmd", "id": i, "cmd": "import_sliced", "args": {"name": name, "b64": "<%d chars>" % len(data)}})


def export_misc(r):
    csv = "no,title,customer\r\n42,Desk organizer,Ana Souza\r\n"
    rows = json.loads((INPUTS / "quotes.json").read_text("utf-8"))
    # Replay creates a new record. Its id must be present in the reply before a client can print it.
    r.cmd("save_quotes", {"quotes": [*rows, {**rows[0], "id": "q-export", "no": 42}], "base": rows}, id=0)
    r.cmd("export_file", {"name": "quote-0042.csv", "text": csv}, id=1)
    r.cmd("export_file", {"name": "../evil.sh", "text": "x"}, id=2)
    r.cmd("nope", {}, id=3)
    r.cmd("save_quotes", {"quotes": "not a list"}, id=4)
    huge = [{"note": "x" * r.host.core.STORE_SAVE_CAP}]  # over the save cap: refused, quotes.json untouched
    r.page.on_message({"type": "cmd", "id": 6, "cmd": "save_quotes", "args": {"quotes": huge}})
    r.record({"type": "cmd", "id": 6, "cmd": "save_quotes", "args": {"quotes": "<%d-byte quote list>" % len(huge[0]["note"])}})

    def boom(host, args, rid):
        raise RuntimeError("handler bug")
    r.host.COMMANDS["get_state"] = boom
    try:
        r.cmd("get_state", id=5)
    finally:
        r.host.COMMANDS["get_state"] = r.host.cmd_get_state


SCENARIOS = {
    "first_run": (first_run, {}),
    "saved_files": (saved_files, {"saved": True}),
    "slice_single": (slice_single, {}),
    "slice_all": (slice_all, {}),
    "slice_parts": (slice_parts, {}),
    "slice_bambu": (slice_bambu, {}),
    "slice_no_consumption": (slice_no_consumption, {}),
    "slice_integrity": (slice_integrity, {}),
    "unreadable_quotes": (unreadable_quotes, {}),
    "import_sliced": (import_sliced, {}),
    "export_misc": (export_misc, {}),
}


def generate():
    return {name: scenario(fn, **kw) for name, (fn, kw) in SCENARIOS.items()}


def dump(steps):
    return json.dumps(steps, indent=1, ensure_ascii=False, sort_keys=True) + "\n"


def main(argv):
    fresh = generate()
    if "--check" in argv:
        stale = [n for n, s in fresh.items() if not (OUT / (n + ".json")).is_file()
                 or (OUT / (n + ".json")).read_text("utf-8") != dump(s)]
        print("contract fixtures stale: %s" % stale if stale else "contract fixtures up to date")
        return 1 if stale else 0
    OUT.mkdir(exist_ok=True)
    for name, steps in fresh.items():
        (OUT / (name + ".json")).write_text(dump(steps), "utf-8")
    print("wrote %d scenarios to %s" % (len(fresh), OUT.relative_to(ROOT)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
