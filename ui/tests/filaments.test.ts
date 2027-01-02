// The shop's own filaments: what prices a slot, choosing one on the plate, editing one for a quote or for the list, and a saved quote
// that can be ordered again with the same filament at the same price (docs/ux.md §5.2, §5.3).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick, type App } from "vue";

vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: vi.fn(async () => ({})) }));
import FilamentSection from "../src/components/costs/FilamentSection.vue";
import ManualEntryDialog from "../src/components/plates/ManualEntryDialog.vue";
import CostDefaults from "../src/components/settings/CostDefaults.vue";
import FilamentDialog from "../src/components/settings/FilamentDialog.vue";
import { addForSlot, addToList, editInList, editInQuote, filamentEdit, removeFilament } from "../src/components/settings/filamentOps";
import { plates, settings } from "../src/mock/fixtures";
import { defaultSettings, mergeSettings } from "../src/state/defaults";
import { isDirty } from "../src/state/dirty";
import { COMMON_BRANDS, COMMON_MATERIALS } from "../src/state/filamentLists";
import { chooseFilament, isChosen, putFilament, putInList, quoteFilaments } from "../src/state/filamentActions";
import { filamentOptions, fitScore, namedLike, pickKey, priceSlot, sameProduct } from "../src/state/filaments";
import { openManualEntry } from "../src/state/manual";
import { openQuote, saveQuote, useCurrentSlice } from "../src/state/quotes";
import { derived, patchDraft, patchSettings, clearOverride, setOverride, setPlates, slotMatches, store } from "../src/state/store";
import type { Filament, SavedQuote, SlotMatchView } from "../src/state/types";
import { parseQuotes } from "../src/state/validate";
import { clearToasts } from "@orca-plugins/ui-foundation/src/components/toast";
import { en, load, mount, txt } from "./priceKit";
import { choose } from "./pv";
import { lastToast } from "./settings-helpers";

const fil = (over: Partial<Filament> = {}): Filament => ({ key: "k", material: "PLA", brand: "Acme", name: "Snow", color: "#FAFAFA", minor: 5000, ...over });
const WHITE = "Generic PLA @U1|#e8e8e8", BLUE = "Generic PETG (#12)|#2e6fbf";
const flush = async () => { for (let i = 0; i < 6; i++) { await nextTick(); await Promise.resolve(); } };
const at = (plate: number, row = 0): SlotMatchView => slotMatches.value[plate]![row]!;
const price = (): number => { const s = derived.value.selected; if (!s?.ok) throw new Error("expected a price"); return s.price; };
const filamentCost = (): number => { const r = derived.value.result; if (!r.ok) throw new Error("expected a result"); return r.lines.find((l) => l.id === "filament")!.perOrder; };
/** The shop works in dollars from now on; its quotes were in reais. */
const inDollars = (): void => { store.settings = { ...store.settings, currency: "USD" }; store.spoolman.data.currency = null; };
const last = <T>(xs: readonly T[]): T => xs[xs.length - 1]!;
const mounted: { app: App; root: HTMLElement }[] = [];
const show = async (c: Parameters<typeof mount>[0]): Promise<HTMLElement> => { const m = mount(c); mounted.push(m); await flush(); return m.root; };
const reload = (q: SavedQuote): void => {
  const parsed = parseQuotes(JSON.parse(JSON.stringify([q])));
  expect(parsed.bad).toEqual([]);
  store.quotes = parsed.quotes;
  openQuote(q.id);
};

beforeEach(() => { en(); clearToasts(); load("ok"); });
afterEach(() => { filamentEdit.value = null; mounted.splice(0).forEach((m) => { m.app.unmount(); m.root.remove(); }); document.body.innerHTML = ""; });

describe("what prices a slot", () => {
  const by = (from: Parameters<typeof priceSlot>[1]) => priceSlot({ preset: "PLA", at: "0:0" }, from, 2);
  const all = { filament: fil(), typed: 4000, general: 3000, presetCost: 20 };
  test.each([
    ["the filament's own price", all, { pricePerKgMinor: 5000, source: "list", priceSource: "list" }],
    ["a filament with no price takes the general cost", { ...all, filament: fil({ minor: null }) }, { pricePerKgMinor: 3000, source: "list", priceSource: "general" }],
    ["a price typed for the preset before there was a list", { ...all, filament: null }, { pricePerKgMinor: 4000, source: "manual", priceSource: "manual" }],
    ["the general cost", { ...all, filament: null, typed: undefined }, { pricePerKgMinor: 3000, source: "general", priceSource: "general" }],
    ["the OrcaSlicer preset, only with no general cost", { ...all, filament: null, typed: undefined, general: null }, { pricePerKgMinor: 2000, source: "preset", priceSource: "preset" }],
    ["a filament with no price and no general cost: the preset's", { ...all, filament: fil({ minor: null }), general: null }, { pricePerKgMinor: 2000, source: "list", priceSource: "preset" }],
    ["nothing", { filament: null, general: null, presetCost: null }, { pricePerKgMinor: 0, source: "none", priceSource: null, priceKnown: false }],
    ["a 0 is no price", { filament: fil({ minor: 0 }), typed: 0, general: 0, presetCost: 0 }, { pricePerKgMinor: 0, source: "list", priceSource: null, priceKnown: false }],
  ] as const)("%s", (_name, from, want) => { expect(by(from)).toMatchObject(want); });
  test("slots that share a key share a price: the key says it", () => {
    expect(by(all).key).not.toBe(by({ ...all, filament: fil({ minor: 5001 }) }).key);
    expect(by({ filament: fil({ minor: null }), general: 1 }).key).not.toBe(by({ filament: fil({ minor: null }), general: 2 }).key);
  });
});

describe("choosing one", () => {
  test("it goes on every plate with that preset and color, is one line of the breakdown, and the next slice takes it too", () => {
    putInList(fil());
    chooseFilament(at(0), fil());
    expect([at(0), at(1), at(2)].map((m) => m.filament?.key)).toEqual(["k", "k", "k"]);
    expect(at(0, 1).filament?.key).toBe("fil-blue");
    expect(new Set([at(0), at(1), at(2)].map((m) => m.key)).size).toBe(1);
    expect(store.settings.filamentPicks).toEqual({ [WHITE]: "k", [BLUE]: "fil-blue" });
    setPlates(plates().slice(0, 1));
    expect(at(0).filament?.key).toBe("k");
  });
  test("the same preset in another color is another filament", () => {
    store.plates = store.plates.map((p, i) => (i === 1 ? { ...p, slots: p.slots.map((s) => ({ ...s, color: "#FF0000" })) } : p));
    expect(at(0).filament?.key).toBe("fil-white");
    expect(at(1)).toMatchObject({ filament: null, source: "general" });
  });
  test("back to the general cost: nothing is left chosen or typed for it", () => {
    store.settings = { ...store.settings, manualPrices: { "Generic PLA @U1": 7777, other: 1 } };
    chooseFilament(at(0), null);
    expect(at(0)).toMatchObject({ filament: null, source: "general", pricePerKg: 90 });
    expect(isChosen(at(0))).toBe(false);
    expect(store.settings.manualPrices).toEqual({ other: 1 });
  });
  test("one deleted from the list is the general cost again", () => {
    removeFilament("fil-white");
    expect(at(0)).toMatchObject({ filament: null, source: "general" });
    lastToast()!.action!.run();
    expect(at(0).filament?.key).toBe("fil-white");
  });
});

describe("editing from the calculator", () => {
  test("only this quote changes; a new quote has the list's price again", () => {
    const before = filamentCost();
    putFilament({ ...at(0).filament!, minor: 19980 }, false, [at(0)]);
    expect(at(1).pricePerKg).toBe(199.8); // every plate that has it
    expect(filamentCost()).toBeGreaterThan(before);
    expect(store.settings.filaments.find((f) => f.key === "fil-white")!.minor).toBe(9990);
    expect(isDirty()).toBe(true);
    patchDraft({ filaments: undefined });
    expect(filamentCost()).toBe(before);
  });
  test("with the list ticked the shop's price changes, and the quote has no copy of its own", () => {
    putFilament({ ...at(0).filament!, minor: 19980 }, true, [at(0)]);
    expect(store.settings.filaments.find((f) => f.key === "fil-white")!.minor).toBe(19980);
    expect(store.draft.filaments).toBeUndefined();
    expect(at(0).pricePerKg).toBe(199.8);
  });
  test("a filament of this quote alone is never remembered for the next one", () => {
    putFilament(fil(), false, [at(0)]);
    expect([at(0), at(1)].map((m) => m.filament?.key)).toEqual(["k", "k"]);
    expect(store.settings.filamentPicks[WHITE]).toBe("fil-white");
    expect(quoteFilaments.value.some((f) => f.key === "k")).toBe(true);
    expect(store.settings.filaments.some((f) => f.key === "k")).toBe(false);
  });
});

describe("a saved quote", () => {
  const save = async (): Promise<SavedQuote> => { const q = await saveQuote(); if (!q) throw new Error("not saved"); return q; };

  test("keeps the whole filament: with the list changed or emptied it opens with the same one and the same price", async () => {
    putFilament(fil(), true, [at(0)]);
    const q = await save(), paid = price();
    expect(q.plates[0]!.slots[0]).toMatchObject({ source: "list", filament: fil() });
    patchSettings(() => ({ filaments: [fil({ minor: 99999, name: "Renamed" })], filamentPicks: {} }));
    store.settings = { ...store.settings, defaults: { ...store.settings.defaults, filamentPerKgMinor: 1 } };
    reload(q);
    expect(price()).toBe(paid);
    expect(at(0).filament).toEqual(fil());
    expect(isDirty()).toBe(false);
    patchSettings(() => ({ filaments: [] }));
    expect(price()).toBe(paid);
  });
  test("can be edited in place, and the list stays as it is", async () => {
    const q = await save(), paid = price();
    reload(q);
    putFilament({ ...at(0).filament!, minor: 30000 }, false, [at(0), at(1), at(2)]);
    expect([at(0), at(1), at(2)].map((m) => m.pricePerKg)).toEqual([300, 300, 300]);
    expect(price()).toBeGreaterThan(paid);
    expect(store.settings.filaments.find((f) => f.key === "fil-white")!.minor).toBe(9990);
    const again = await save();
    expect(again.id).toBe(q.id);
    expect(again.plates[1]!.slots[0]!.filament).toMatchObject({ key: "fil-white", minor: 30000 });
  });
  test("still offers the filament it was saved with after another was tried", async () => {
    putFilament(fil(), true, [at(0)]);
    const q = await save(), paid = price();
    patchSettings((s) => ({ filaments: s.filaments.filter((f) => f.key !== "k") }));
    reload(q);
    chooseFilament(at(0), quoteFilaments.value.find((f) => f.key === "fil-black")!);
    expect(price()).not.toBe(paid);
    chooseFilament(at(0), quoteFilaments.value.find((f) => f.key === "k")!);
    expect(price()).toBe(paid);
    expect(isDirty()).toBe(false);
  });
  test("ordered again on the current slice, it is the same filament at the same price", async () => {
    putFilament(fil(), true, [at(0)]);
    const q = await save();
    patchSettings(() => ({ filaments: [], filamentPicks: {} }));
    reload(q);
    useCurrentSlice();
    expect(store.draft.frozenPlates).toBeNull();
    expect([at(0), at(1), at(2)].map((m) => m.filament)).toEqual([fil(), fil(), fil()]);
    expect(at(0, 1).filament?.name).toBe("Ocean Blue");
    expect(at(0).pricePerKg).toBe(50);
  });
  test("its general cost can be changed, only where it was used, and reset to the saved one", async () => {
    chooseFilament(at(0), null);
    const q = await save(), paid = price();
    store.settings = { ...store.settings, defaults: { ...store.settings.defaults, filamentPerKgMinor: 100 } };
    reload(q);
    expect(derived.value.defaults.filamentPerKgMinor).toBe(9000); // what it was saved with
    setOverride("filamentPerKgMinor", 20000);
    expect([at(0).pricePerKg, at(0, 1).pricePerKg]).toEqual([200, 124]);
    clearOverride("filamentPerKgMinor");
    expect(price()).toBe(paid);
    expect(isDirty()).toBe(false);
  });
  test("in another currency than the shop's, only its own filaments are offered", async () => {
    const q = await save();
    inDollars();
    reload(q);
    expect(quoteFilaments.value.map((f) => f.key).sort()).toEqual(["fil-blue", "fil-white"]);
  });
  test("a filament that is not one is a damaged quote, not a free one", async () => {
    const q = JSON.parse(JSON.stringify(await save())) as SavedQuote;
    Object.assign(q.plates[0]!.slots[0]!, { filament: { key: 1 } });
    expect(parseQuotes([q]).quotes).toEqual([]);
  });
});

describe("the lists to pick from", () => {
  const list = [fil({ key: "a" }), fil({ key: "b", brand: "Zeta", name: "Snow" }), fil({ key: "c", material: "PETG", name: "Sea" })];
  test("the shop's own first, then the common ones, each once", () => {
    const o = filamentOptions([fil({ brand: "grilon3" }), ...list], { material: "", brand: "" });
    expect(o.brands.slice(0, 3)).toEqual(["Acme", "grilon3", "Zeta"]);
    expect(o.brands.filter((b) => /grilon3/i.test(b))).toHaveLength(1);
    expect(o.materials.slice(0, 2)).toEqual(["PETG", "PLA"]);
    for (const m of COMMON_MATERIALS) expect(o.materials).toContain(m);
    expect(COMMON_BRANDS).toContain("Grilon3");
  });
  test("names are those of the brand and the material", () => {
    expect(filamentOptions(list, { material: "", brand: "" }).names).toEqual(["Sea", "Snow"]);
    expect(filamentOptions(list, { material: "pla", brand: "" }).names).toEqual(["Snow"]);
    expect(filamentOptions(list, { material: "PETG", brand: "Zeta" }).names).toEqual([]);
  });
  test("a typed name means one filament only when it can be just that one", () => {
    expect(namedLike(list, fil({ key: "new", material: "", brand: "", name: " snow " }))).toBeUndefined(); // two brands use it
    expect(namedLike(list, fil({ key: "new", material: "", brand: "Zeta", name: "snow" }))?.key).toBe("b");
    expect(namedLike(list, fil({ key: "new", name: "" }))).toBeUndefined();
  });
  test("one product, whatever the case; with no name the color tells them apart", () => {
    expect(sameProduct(fil(), fil({ key: "x", brand: "ACME", color: "#000000", minor: 1 }))).toBe(true);
    expect(sameProduct(fil({ name: "" }), fil({ name: "", color: "#000000" }))).toBe(false);
  });
  test("the best fit for a slot is its material, then the nearest color", () => {
    const slot = { material: "PLA", color: "#FFFFFF" };
    const order = [fil({ key: "petg", material: "PETG", color: "#FFFFFF" }), fil({ key: "black", color: "#000000" }), fil({ key: "white", color: "#FEFEFE" }), fil({ key: "unknown", color: null })];
    expect(order.sort((a, b) => fitScore(slot, a) - fitScore(slot, b)).map((f) => f.key)).toEqual(["white", "black", "unknown", "petg"]);
  });
  test("a choice is kept by preset and color, and a row with no preset has none", () => {
    expect(pickKey("PLA", "#ABCDEF")).toBe("PLA|#abcdef");
    expect(pickKey("PLA", null)).toBe("PLA|");
    expect(pickKey(" ", "#ABCDEF")).toBeNull();
  });
});

describe("the settings file", () => {
  test("rows that are not filaments are dropped and kept aside; an older file has an empty list and no general cost", () => {
    const base = defaultSettings("USD", "Direct");
    const s = mergeSettings({ filaments: [fil(), { key: "x", material: 3 }, null, fil({ key: "y", color: "red", minor: -4 })], filamentPicks: { a: "k", b: 4 } } as never, base);
    expect(s.filaments[0]).toEqual(fil());
    expect(s.filaments.every((f) => typeof f.material === "string" && (f.minor === null || f.minor > 0))).toBe(true);
    expect(s.filamentPicks).toEqual({ a: "k" });
    const old = mergeSettings({ onboarded: true } as never, base);
    expect([old.filaments, old.filamentPicks, old.defaults.filamentPerKgMinor]).toEqual([[], {}, null]);
  });
});

describe("the window", () => {
  const box = (id: string): HTMLInputElement => { const el = document.querySelector<HTMLElement>(`[data-testid=${id}]`)!; return el instanceof HTMLInputElement ? el : el.querySelector("input")!; };
  const type = async (el: HTMLInputElement, v: string): Promise<void> => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); await flush(); };
  const priceBox = (): HTMLInputElement => document.querySelector<HTMLInputElement>("#fd-price")!;
  const press = async (id: string): Promise<void> => { document.querySelector<HTMLElement>(`[data-testid=${id}]`)!.click(); await flush(); };
  const ticked = (): boolean | undefined => document.querySelector<HTMLInputElement>("input[data-testid=filament-to-list], [data-testid=filament-to-list] input")?.checked;
  const error = (): string => txt(document.querySelector("[data-testid=filament-error]"));

  test("a new one for a slot starts with its material and color, and is saved in the list unless told otherwise", async () => {
    await show(FilamentDialog);
    addForSlot(at(0)); await flush();
    expect([box("filament-material").value, box("filament-brand").value, ticked()]).toEqual(["PLA", "", true]);
    await type(box("filament-brand"), "Grilon3"); await type(box("filament-name"), "Blanco Nieve"); await type(priceBox(), "45");
    await press("filament-save");
    expect(filamentEdit.value).toBeNull();
    expect(last(store.settings.filaments)).toMatchObject({ material: "PLA", brand: "Grilon3", name: "Blanco Nieve", color: "#E8E8E8", minor: 4500 });
    expect(at(2).filament?.name).toBe("Blanco Nieve");
  });
  test("picking a name of the list fills in its color and price, and saving chooses that one instead of a second row", async () => {
    await show(FilamentDialog);
    const rows = store.settings.filaments.length;
    addForSlot(at(0)); await flush();
    await type(box("filament-name"), "Galaxy Black");
    expect([box("filament-brand").value, priceBox().value, ticked()]).toEqual(["Prusament", "129.90", false]);
    await press("filament-save");
    expect(store.settings.filaments).toHaveLength(rows);
    expect(at(0).filament).toMatchObject({ key: "fil-black", color: "#222222" });
  });
  test("a price already typed is not replaced by picking a name", async () => {
    await show(FilamentDialog);
    addForSlot(at(0)); await flush();
    await type(priceBox(), "77");
    await type(box("filament-name"), "Galaxy Black");
    expect(priceBox().value).toBe("77.00");
  });
  test("editing one from the calculator is for this quote until the list is ticked", async () => {
    await show(FilamentDialog);
    editInQuote(at(0).filament!); await flush();
    expect(ticked()).toBe(false);
    await type(priceBox(), "150"); await press("filament-save");
    expect([at(0).pricePerKg, at(2).pricePerKg]).toEqual([150, 150]);
    expect(store.settings.filaments.find((f) => f.key === "fil-white")!.minor).toBe(9990);
  });
  test("in Settings: something to call it by, and no second row for one product", async () => {
    await show(FilamentDialog);
    addToList(); await flush();
    expect(ticked()).toBeUndefined(); // it is the list
    await press("filament-save");
    expect(error()).toBe("Enter at least a material, a brand or a color name.");
    await type(box("filament-material"), "PLA"); await type(box("filament-brand"), "sunlu"); await type(box("filament-name"), "cotton white");
    await press("filament-save");
    expect(error()).toBe("This filament is already in your list.");
    await type(box("filament-name"), "Ivory"); await press("filament-save");
    expect(last(store.settings.filaments)).toMatchObject({ brand: "sunlu", name: "Ivory" });
    editInList(store.settings.filaments.find((f) => f.key === "fil-white")!); await flush();
    await type(priceBox(), ""); await press("filament-save");
    expect(store.settings.filaments.find((f) => f.key === "fil-white")!.minor).toBeNull(); // the general cost
    expect(at(0).pricePerKg).toBe(90);
  });
  test("a quote in another currency cannot put its price in the shop's list", async () => {
    const q = (await saveQuote())!;
    inDollars();
    reload(q);
    await show(FilamentDialog);
    editInQuote(at(0).filament!); await flush();
    expect(ticked()).toBeUndefined();
    await type(priceBox(), "150"); await press("filament-save");
    expect(at(0).pricePerKg).toBe(150);
    expect(store.settings.filaments.find((f) => f.key === "fil-white")!.minor).toBe(9990);
  });
  test("a manual entry can take a filament of the list, which says its material, color and price", async () => {
    await show(ManualEntryDialog);
    openManualEntry(); await flush();
    expect(document.querySelector("#me-price")).not.toBeNull();
    await choose(document.querySelector("[data-testid=manual-filament]")!, "PLA · Prusament Galaxy Black");
    expect(document.querySelector("#me-price")).toBeNull();
    await type(document.querySelector<HTMLInputElement>("#me-grams")!, "100");
    await press("manual-save");
    const entry = last(store.plates);
    expect(entry.slots[0]).toMatchObject({ material: "PLA", color: "#222222", filament: { key: "fil-black" } });
    expect(at(entry.index)).toMatchObject({ source: "list", pricePerKg: 129.9 });
  });
});

describe("where it is shown", () => {
  test("Costs › Filament: this quote's general cost, and each filament once with what a kg costs", async () => {
    store.settings = { ...store.settings, ui: { ...store.settings.ui, open: { filament: true } } };
    const el = await show(FilamentSection);
    const rows = () => [...el.querySelectorAll("[data-used-filament]")].map(txt);
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain("PLA · Sunlu Cotton White");
    expect(rows()[0]).toContain("R$99.90/kg");
    putFilament({ ...at(0).filament!, minor: 11100 }, false, [at(0)]); await flush();
    expect(rows()[0]).toContain("Only in this quote");
    chooseFilament(at(0), null); await flush();
    expect(rows().some((r) => r.includes("Choose a filament"))).toBe(true);
  });
  test("Settings › Costs: the list, with an invitation while it is empty", async () => {
    const el = await show(CostDefaults);
    const names = () => [...el.querySelectorAll("[data-filament-row] .fl-name")].map(txt);
    expect(names()).toEqual(settings().filaments.map((f) => `${f.brand} ${f.name}`.trim()).sort((a, b) => names().indexOf(a) - names().indexOf(b)));
    el.querySelector<HTMLElement>("[aria-label='Remove Sunlu Cotton White']")!.click(); await flush();
    expect(names()).not.toContain("Sunlu Cotton White");
    patchSettings(() => ({ filaments: [] })); await flush();
    expect(el.querySelector("[data-filaments-empty]")).not.toBeNull();
  });
});
