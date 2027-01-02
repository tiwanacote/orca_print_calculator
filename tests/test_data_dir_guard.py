"""The plugin writes only in the storage folder OrcaSlicer gives it. Loaded from a source checkout, also one inside a folder
that happens to be named orca_plugins, it leaves everything beside that checkout as it was."""
import logging
import shutil
import tempfile
import unittest
from pathlib import Path

from fakes import install_orca, load_plugin

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
KEY = "orca_print_calculator"


def snapshot(folder):
    """Names + mtimes directly in `folder`, plus everything under `folder/<plugin>` (the old leak's target)."""
    if folder is None or not folder.is_dir():
        return {}
    out = {p.name: p.stat().st_mtime_ns for p in folder.iterdir()}
    sub = folder / KEY
    if sub.is_dir():
        out.update({str(p): p.stat().st_mtime_ns for p in sub.rglob("*")})
    return out


class NothingBesideTheCheckout(unittest.TestCase):
    def flow(self, src, parent):
        """Load the package from `src`, run get_state, unload: nothing changes in `parent` (the checkout root's)."""
        before = snapshot(parent)
        orca = install_orca()
        self.addCleanup(shutil.rmtree, Path(orca.storage_dir).parents[3], True)
        pkg = load_plugin(src)
        pkg.PrintCalculator().register_capabilities()
        page = pkg.CalculatorPage()
        page.on_load()
        try:
            page.on_message({"type": "cmd", "id": 1, "cmd": "get_state", "args": {}})
            self.assertTrue(page.posted[-1]["ok"])
        finally:
            page.on_unload()
            logger = logging.getLogger(KEY)
            for hd in list(logger.handlers):
                hd.close()
                logger.removeHandler(hd)
        self.assertEqual(snapshot(parent), before)

    def test_this_checkout(self):
        plugins = next((p for p in ROOT.parents if p.name == "orca_plugins"), None)
        self.flow(SRC, plugins.parent if plugins is not None else None)

    def test_a_checkout_inside_a_folder_named_orca_plugins(self):   # runs everywhere, CI included
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp, True)
        src = tmp / "orca_plugins" / "checkout" / "src"
        shutil.copytree(SRC, src, ignore=shutil.ignore_patterns("__pycache__"))
        (tmp / KEY).mkdir()   # a stray folder from before the fix: compared before/after, not asserted absent
        self.flow(src, tmp)


if __name__ == "__main__":
    unittest.main()
