// A kg that costs a fraction of a cent is priced exactly through the whole order, and a quote whose filament was priced by a Spoolman
// spool, before the shop had a list of its own, keeps what it cost.
import { describe, expect, test, vi } from "vitest";
import MaterialRow from "../src/components/plates/MaterialRow.vue";
import { pricedByText } from "../src/components/plates/slots";
import { computeQuote, type QuoteOk } from "../src/engine/quote";
import { exportText } from "../src/quoteFlow";
import { isDirty } from "../src/state/dirty";
import { chooseFilament } from "../src/state/filamentActions";
import { openQuote, saveQuote } from "../src/state/quotes";
import { derived, setOverride, store } from "../src/state/store";
import type { SavedQuote } from "../src/state/types";
import { parseQuotes } from "../src/state/validate";
import { mount, txt } from "./priceKit";
import { sale } from "./saleKit";

vi.mock("../src/bridge", async (orig) => ({ ...await orig(), call: vi.fn(async () => ({})) }));

/** A sale of filament that costs `reel` for 2 kg, from the cost per kg in its OrcaSlicer preset. */
function reels(currency = "USD", grams = 2000, reel = 16.99, byPlates = false): void {
  sale(currency, grams, byPlates);
  store.plates[0]!.slots[0]!.costPerKg = reel / 2;
}
const match = () => derived.value.slotMatches[0]![0]!;
const result = (): QuoteOk => {
  const r = derived.value.result;
  if (!r.ok) throw new Error(JSON.stringify(r.problems));
  return r;
};
function reopen(q: SavedQuote): void {
  store.quotes = parseQuotes(JSON.parse(JSON.stringify([q]))).quotes;
  expect(store.quotes).toHaveLength(1);
  openQuote(q.id);
  expect(store.draft.frozenPlates).toBeTruthy();
}

describe("exact material rates through line rounding", () => {
  test.each([["JPY", 1699], ["USD", 16.99], ["KWD", 1.699]] as const)("%s full reel, half tie and partial", async (code, purchase) => {
    for (const grams of [2000, 1000, 500, 1500, 999.999, 1000.001]) {
      const minor = Math.round(grams * 1699 / 2000);
      reels(code, grams, purchase);
      expect(result().orderCost).toBe(minor);
      expect(result().plates[0]!.unitMinor).toBe(minor);
      expect(derived.value.quoteInput.plates[0]!.slots[0]!.pricePerKgMinor).toBe(850);
      const q = (await saveQuote())!;
      reopen(q);
      expect(result().orderCost).toBe(minor);
      expect(derived.value.selected).toMatchObject({ price: minor * 2 });
      expect(exportText(q, "html")!.text).toBeTruthy();
    }
  });
  test("the row shows the half-up price per kg", () => {
    reels();
    const row = mount(MaterialRow, { match: match() });
    expect(txt(row.root)).toContain("$8.50/kg");
    row.app.unmount();
  });
  test("an inconsistent snapshot cannot silently discard the price used by the sheet", async () => {
    reels();
    const q = (await saveQuote())!;
    Reflect.deleteProperty(q.plates[0]!.slots[0]!, "rate");
    expect(parseQuotes([q]).quotes).toEqual([]);
  });
  test("legacy inputs keep the rounded per-kg value they saved", async () => {
    reels();
    const q = (await saveQuote())!;
    q.input.calc = 6;
    for (const p of [q.input.plates[0]!, q.plates[0]!]) {
      Reflect.deleteProperty(p.slots[0]!, "rate");
      p.slots[0]!.pricePerKgMinor = 849;
    }
    reopen(q);
    expect(result().orderCost).toBe(1698);
  });
  test.each(["runs", "copies", "slots", "plates"])("two halves across %s round together", (split) => {
    reels("USD", 1000, 16.99, true); // one quantity for all the plates, as before products
    const plate = store.plates[0]!;
    if (split === "runs") store.draft.quantity = 2;
    if (split === "copies") store.draft.plates[0] = { include: true, copies: 2 };
    if (split === "slots") plate.slots.push({ ...plate.slots[0]!, n: 2 });
    if (split === "plates") store.plates.push({ ...plate, index: 1 });
    expect(result().orderCost).toBe(1699);
    store.draft.overrides = { failureBp: 5000 };
    expect(result().orderCost).toBe(2549); // 16.99 and half again
    store.draft.calculation = { calc: 8, failure: { mode: "plate_waste", includesMachine: false } };
    expect(result().orderCost).toBe(3398);
  });
  test("two different rates displaying the same rounded price cannot merge", () => {
    reels("USD", 1000);
    const input = derived.value.quoteInput, first = input.plates[0]!;
    store.plates[0]!.slots[0]!.costPerKg = 8.5;
    const second = { ...derived.value.quoteInput.plates[0]!, index: 1 };
    second.slots = [{ ...second.slots[0]!, key: first.slots[0]!.key }];
    expect(first.slots[0]!.pricePerKgMinor).toBe(second.slots[0]!.pricePerKgMinor);
    expect(computeQuote({ ...input, plates: [first, second] })).toMatchObject({ ok: false, problems: [{ code: "material_price_conflict" }] });
  });
  test.each([0, -1, 1.1, "2000000", null])("an invalid material denominator %s cannot change a saved price", async (mg) => {
    reels();
    const q = (await saveQuote())!;
    Object.assign(q.input.plates[0]!.slots[0]!, { rate: { minor: 1699, mg } });
    expect(computeQuote(q.input).ok).toBe(false);
    expect(parseQuotes([q]).quotes).toEqual([]);
  });
});

describe("a quote whose filament was priced by a Spoolman spool", () => {
  /** As one was saved: the spool and the server it came from, and the price of a 2 kg reel. */
  async function spoolQuote(priceSource: "spool" | "filament" | undefined): Promise<SavedQuote> {
    reels("USD", 2000);
    const q = JSON.parse(JSON.stringify(await saveQuote())) as SavedQuote, key = "sm:3:1";
    q.input.plates[0]!.slots[0]!.key = key;
    Object.assign(q.plates[0]!, { server: "https://inventory.example/room" });
    const slot = q.plates[0]!.slots[0]!;
    Object.assign(slot, { key, source: "assigned", filamentId: 3, spoolId: 1, spoolPinned: true, priceSource });
    if (!priceSource) Reflect.deleteProperty(slot, "priceSource");
    return q;
  }
  test.each(["spool", "filament", undefined] as const)("price source %s: same total, and it says the price is the saved one", async (by) => {
    const q = await spoolQuote(by);
    Object.assign(store.settings, { filaments: [{ key: "a", material: "PETG", brand: "Acme", name: "Blue", color: null, minor: 100 }], filamentPicks: { "PETG|": "a" } });
    store.settings.defaults.filamentPerKgMinor = 100;
    reopen(q);
    expect(derived.value.selected).toMatchObject({ price: q.summary.price });
    expect(result().orderCost).toBe(1699);
    expect(match()).toMatchObject({ source: "saved", priceSource: "saved", filament: null, pricePerKg: 8.5 });
    expect(pricedByText(match())).toBe("Saved price");
    expect(isDirty()).toBe(false);
    const row = mount(MaterialRow, { match: match() });
    expect(txt(row.root)).toContain("Saved price");
    row.app.unmount();
    for (const kind of ["html", "csv"] as const) expect(exportText(q, kind)!.text).not.toMatch(/inventory\.example/i);
  });
  test("changing its general cost leaves that price alone; choosing a filament replaces it and what it said of the spool", async () => {
    const q = await spoolQuote("spool");
    reopen(q);
    setOverride("filamentPerKgMinor", 5000);
    expect(derived.value.selected).toMatchObject({ price: q.summary.price });
    chooseFilament(match(), { key: "b", material: "PETG", brand: "Acme", name: "Red", color: null, minor: 2000 });
    expect(result().orderCost).toBe(4000);
    const again = (await saveQuote())!;
    const slot = again.plates[0]!.slots[0]!;
    expect(slot).toMatchObject({ source: "list", priceSource: "list", filament: { brand: "Acme", name: "Red" } });
    for (const k of ["rate", "filamentId", "spoolId", "spoolPinned"]) expect(slot).not.toHaveProperty(k);
  });
});
