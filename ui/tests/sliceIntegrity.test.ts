import { beforeEach, expect, test, vi } from "vitest";
import steps from "../../tests/contract/slice_integrity.json";
import { exportBlock, exportText, savedExportBlock } from "../src/quoteFlow";
import { chooseFilament, isChosen, putFilament } from "../src/state/filamentActions";
import { openQuote, saveQuote } from "../src/state/quotes";
import { derived, setPlates, store } from "../src/state/store";
import type { HostPlate, SlotMatchView } from "../src/state/types";
import { parseQuotes } from "../src/state/validate";
import { sale } from "./saleKit";

vi.mock("../src/bridge", async (orig) => ({ ...await orig(), call: vi.fn(async () => ({})) }));
const plates = steps.flatMap((step) => step.out.flatMap((m) => m.data.plates as HostPlate[]));
const views = () => derived.value.slotMatches[0];
/** A filament of this quote alone, at that price per kg. */
const choose = (m: SlotMatchView, minor: number): void => putFilament({ key: `f${minor}`, material: "PLA", brand: "Acme", name: `At ${minor}`, color: null, minor }, false, [m]);
beforeEach(() => { sale(); });

test.each(["constructor", "toString", "__proto__"])("a real preset named %s uses only the filament chosen for it", (preset) => {
  store.plates[0]!.slots[0]!.preset = preset;
  expect(isChosen(views()[0]!)).toBe(false);
  choose(views()[0]!, 3150);
  expect(isChosen(views()[0]!)).toBe(true);
  expect(views()[0]).toMatchObject({ source: "list", pricePerKg: 31.5 });
  chooseFilament(views()[0]!, null);
  expect(isChosen(views()[0]!)).toBe(false);
  expect(views()[0]).toMatchObject({ priceSource: "preset", pricePerKg: 20 });
});

test.each([
  ["bad second weight", 0, true], ["complete split", 1, false], ["missing split", 2, true],
  ["independent rounding", 3, false], ["mismatched mass", 4, true],
  ["3MF zero plus unreadable", 7, true], ["3MF explicit zero", 8, false],
] as const)("%s survives the host, save, reload and reopen", async (_name, index, blocked) => {
  setPlates([plates[index]]);
  const why = blocked ? "quote.blockedUnknown" : "";
  expect(exportBlock()).toBe(why);
  const q = (await saveQuote())!;
  expect(q).toBeTruthy();
  if (index === 1) expect(q.summary.price).toBe(400);
  store.quotes = parseQuotes(JSON.parse(JSON.stringify([q]))).quotes;
  openQuote(q.id);
  expect(exportBlock()).toBe(why);
  expect(savedExportBlock(store.quotes[0])).toBe(why);
  for (const kind of ["csv", "html"] as const) expect(exportText(store.quotes[0], kind) === null).toBe(blocked);
});

test("each preset is priced by its own cost, in the slice it came with", async () => {
  setPlates([plates[5]]);
  expect(views()[0]).toMatchObject({ source: "preset", pricePerKg: 100 });
  expect(derived.value.selected).toMatchObject({ price: 2000 });
  setPlates([plates[6]]);
  expect(exportBlock()).toBe("quote.blockedIncomplete");
  setPlates([plates[10]]);
  expect(views()[0]).toMatchObject({ source: "preset", pricePerKg: 100 });
  setPlates([plates[11]]);
  expect(views()[0]).toMatchObject({ source: "preset", pricePerKg: 24 });
  const q = (await saveQuote())!;
  expect(q.summary.price).toBe(480);
  openQuote(q.id);
  expect(derived.value.selected).toMatchObject({ price: 480 });
  expect(exportBlock()).toBe("");
});

test("a row with no preset name keeps its own filament, and an old price saved under a blank name is never used", async () => {
  const p = plates[9];
  store.settings.manualPrices[""] = 50;
  store.settings.filamentPicks = { "|": "old", "": "old" };
  store.settings.filaments = [{ key: "old", material: "PLA", brand: "", name: "Old", color: null, minor: 50 }];
  setPlates([p, { ...p, index: 1 }]);
  expect(exportBlock()).toBe("quote.blockedIncomplete");
  choose(views()[0], 2000);
  expect(views().map((v) => v.pricePerKg)).toEqual([20, null]);
  expect(derived.value.slotMatches[1][0].pricePerKg).toBeNull();
  expect(exportBlock()).toBe("quote.blockedIncomplete");
  choose(views()[1], 3000);
  expect(views()[0].key).not.toBe(views()[1].key);
  expect(store.settings.manualPrices).toEqual({ "": 50 });
  chooseFilament(views()[0], null);
  expect(views().map((v) => v.pricePerKg)).toEqual([null, 30]);
  setPlates([p]);
  expect(views().map((v) => v.pricePerKg)).toEqual([null, null]);
  choose(views()[0], 2000);
  choose(views()[1], 3000);
  expect(exportBlock()).toBe("");
  expect((await saveQuote())?.summary.price).toBe(1000);
});

