// The workshop's printers: each plate is priced with the printer it was sliced for (docs/ux.md §5.1, state/printers.ts).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";

const call = vi.fn();
vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: (...a: unknown[]) => call(...a) }));

import MachineSection from "../src/components/costs/MachineSection.vue";
import ManualEntryDialog from "../src/components/plates/ManualEntryDialog.vue";
import PlateList from "../src/components/plates/PlateList.vue";
import PriceFlags from "../src/components/price/PriceFlags.vue";
import { computeQuote, type QuoteInput } from "../src/engine/quote";
import { setLocale } from "../src/i18n";
import { BAMBU_HOST, HOST, plates, settings, slicedOn } from "../src/mock/fixtures";
import { mergeSettings, migrateSettings, newDraft } from "../src/state/defaults";
import { deriveQuote, type DeriveInput } from "../src/state/derive";
import { isDirty } from "../src/state/dirty";
import { closeManualEntry, openManualEntry, putManual } from "../src/state/manual";
import { findPrinter, modelChoices, modelOf, nameOf } from "../src/state/printers";
import { openQuote, saveQuote, useCurrentSettings, useCurrentSlice } from "../src/state/quotes";
import * as S from "../src/state/store";
import type { HostPlate, PrinterProfile, SavedQuote, Settings } from "../src/state/types";
import { isSavedQuote } from "../src/state/validate";
import { load, mount, txt } from "./priceKit";

const A: PrinterProfile = { watts: 100, acquisitionMinor: 400000, lifetimeHours: 4000 };
const B: PrinterProfile = { watts: 300, acquisitionMinor: 900000, lifetimeHours: 3000, name: "Big one", model: "Bambu Lab X1 Carbon" };
const two = { "Snapmaker U1": A, "printer-2": B };
const on = (p: HostPlate, printer: HostPlate["printer"]): HostPlate => ({ ...p, printer });
/** Plate 1 on the Snapmaker, plate 2 on the Bambu. */
const mixed = (): HostPlate[] => { const [a, b] = plates(); return [a!, on(b!, slicedOn(BAMBU_HOST))]; };
const input = (over: Partial<DeriveInput> & { printers?: Settings["printers"] } = {}): DeriveInput => {
  const s = settings({ printers: over.printers ?? two });
  return { settings: s, draft: newDraft(s), plates: mixed(), host: HOST, spoolman: { filaments: [], spools: [] }, spooler: null, currency: "BRL", ...over };
};
const line = (q: QuoteInput, id: string): number => { const r = computeQuote(q); if (!r.ok) throw new Error("no price"); return r.lines.find((l) => l.id === id)?.perOrder ?? 0; };

let mounted: ReturnType<typeof mount>[] = [];
const show = async (...a: Parameters<typeof mount>): Promise<HTMLElement> => { const m = mount(...a); mounted.push(m); await nextTick(); return m.root; };
beforeEach(() => {
  setLocale("en");
  call.mockReset();
  call.mockImplementation((cmd: string, args: { quotes?: SavedQuote[]; settings?: Settings }) => Promise.resolve(cmd === "save_quotes" ? { quotes: args.quotes } : cmd === "save_settings" ? { settings: args.settings } : {}));
});
afterEach(() => { closeManualEntry(); mounted.forEach((m) => { m.app.unmount(); m.root.remove(); }); mounted = []; document.body.innerHTML = ""; });

describe("which printer a plate is priced with", () => {
  test("the one of its model, else none", () => {
    expect(findPrinter(two, "Bambu Lab X1 Carbon")).toBe("printer-2");
    expect(findPrinter(two, " snapmaker u1 ")).toBe("Snapmaker U1");
    expect(findPrinter(two, "Bambu Lab P1S")).toBeNull();
    expect(findPrinter({ x: { ...A, model: "" } }, null)).toBeNull(); // two blanks are no match
    const twins = { b: { ...B, model: "Snapmaker U1" }, "Snapmaker U1": A }; // two of one model: always the same one
    expect(findPrinter(twins, "Snapmaker U1")).toBe(findPrinter({ "Snapmaker U1": A, b: twins.b }, "Snapmaker U1"));
  });
  test("the models to choose from: the selected one first, once each, without those of other printers in the list", () => {
    const host = { printerModel: "Prusa MK4S", printerModels: ["Bambu Lab A1", "Prusa MK4S", "Snapmaker U1"] };
    expect(modelChoices(two, "printer-2", host, ["Bambu Lab P1S", "", "bambu lab a1"])).toEqual(["Prusa MK4S", "Bambu Lab A1", "Bambu Lab P1S"]);
    expect(modelChoices(two, "Snapmaker U1", host, [])).toContain("Snapmaker U1"); // its own is offered
    expect(modelChoices({}, "x", { printerModel: null }, [])).toEqual([]); // an older host says nothing
  });
  test("a profile from before printers had names is its model", () => {
    expect([modelOf("Snapmaker U1", A), nameOf("Snapmaker U1", A), nameOf("printer-2", B), modelOf("printer-2", B)]).toEqual(["Snapmaker U1", "Snapmaker U1", "Big one", "Bambu Lab X1 Carbon"]);
  });
  test("selecting another printer in OrcaSlicer changes no plate that says what it was sliced for", () => {
    const before = deriveQuote(input()), after = deriveQuote(input({ host: BAMBU_HOST }));
    expect(after.quoteInput).toEqual(before.quoteInput);
    expect(after.printer.name).toBe("Big one"); // only what the app bar shows
  });
  test("a plate that does not say takes the printer selected in OrcaSlicer", () => {
    const old = mixed().map(({ printer: _p, ...p }) => p);
    const names = (host: typeof HOST) => Object.values(deriveQuote(input({ plates: old, host })).printers).map((p) => p.name);
    expect(names(HOST)).toEqual(["Snapmaker U1", "Snapmaker U1"]);
    expect(names(BAMBU_HOST)).toEqual(["Big one", "Big one"]);
  });
  test("a printer picked by hand holds until the plate is sliced for another model", () => {
    const s = settings({ printers: two }), draft = newDraft(s);
    const picked = { ...draft, plates: { 0: { include: true, copies: 1, printer: { id: "printer-2", slice: "Snapmaker U1" } } } };
    expect(deriveQuote(input({ draft: picked })).printers[0]!.name).toBe("Big one");
    const [first, second] = mixed();
    expect(deriveQuote(input({ draft: picked, plates: [on(first!, { model: "Bambu Lab P1S" }), second!] })).printers[0]!.name).toBe("Bambu Lab P1S");
    expect(deriveQuote(input({ draft: picked, printers: { "Snapmaker U1": A } })).printers[0]!.name).toBe("Snapmaker U1"); // removed from the list
  });
});

describe("the price", () => {
  test("each plate pays its own printer's energy and wear", () => {
    const q = deriveQuote(input()).quoteInput;
    expect(q.costs.machine).toEqual({ wattsW10: 1000, acquisitionCents: 400000, lifetimeHours: 4000 });
    expect(q.plates.map((p) => p.machine)).toEqual([undefined, { wattsW10: 3000, acquisitionCents: 900000, lifetimeHours: 3000 }]);
    const [a, b] = q.plates.map((p) => p.seconds / 3600);
    expect(line(q, "depreciation")).toBe(Math.round(a! * 100) + Math.round(b! * 300));
    expect(Math.abs(line(q, "energy") - (a! * 0.1 + b! * 0.3) * 95)).toBeLessThanOrEqual(1);
  });
  test("one printer for every plate leaves the input as it always was", () => {
    const q = deriveQuote(input({ plates: plates() })).quoteInput;
    expect(q.plates.some((p) => "machine" in p)).toBe(false);
    const same = { "Snapmaker U1": A, "printer-2": { ...A, model: "Bambu Lab X1 Carbon" } }; // two printers that cost the same are one to the engine
    expect(deriveQuote(input({ printers: same })).quoteInput.plates.some((p) => "machine" in p)).toBe(false);
  });
  test("maintenance is one rate for the whole quote, whatever the printers", () => {
    const s = settings({ printers: two }), rate = { ...s, defaults: { ...s.defaults, maintenancePerHourMinor: 150 } };
    const cost = (printers: Settings["printers"]) => line(deriveQuote(input({ settings: { ...rate, printers } })).quoteInput, "maintenance");
    expect(cost(two)).toBeGreaterThan(0);
    expect(cost(two)).toBe(cost({ "Snapmaker U1": A, "printer-2": { ...A, model: "Bambu Lab X1 Carbon" } }));
  });
  test("a printer that is not in the list: suggested power, no wear, and the quote says so", () => {
    const d = deriveQuote(input({ printers: { "Snapmaker U1": A } }));
    expect(d.result.ok).toBe(true);
    expect(d.printers[1]).toMatchObject({ id: null, model: "Bambu Lab X1 Carbon", acquisitionMinor: null, lifetimeHours: null, source: "match" });
    expect(d.quoteInput.plates[1]!.machine).toMatchObject({ acquisitionCents: 0, lifetimeHours: 0 });
    expect(d.quoteInput.plates[1]!.machine!.wattsW10).toBeGreaterThan(0);
    expect(d.notCounted).toEqual([{ kind: "wear" }]);
    const left = { ...input({ printers: { "Snapmaker U1": A } }) }; // a plate left out needs no printer
    expect(deriveQuote({ ...left, draft: { ...left.draft, plates: { 1: { include: false, copies: 1 } } } }).notCounted).toEqual([]);
  });
  test("a quote from before items has one printer, the selected one", () => {
    const s = settings({ printers: two });
    const d = deriveQuote(input({ draft: { ...newDraft(s), byPlates: true } }));
    expect(d.quoteInput.plates.some((p) => "machine" in p)).toBe(false);
    expect(d.snapshots.some((p) => "printer" in p)).toBe(false);
    expect(d.quoteInput.costs.machine.wattsW10).toBe(1000);
  });
});

describe("settings", () => {
  test("names survive the file; a damaged one is set aside, not guessed", () => {
    expect(mergeSettings({ printers: two }, settings()).printers).toEqual(two);
    const m = migrateSettings({ printers: { ok: A, bad: { ...A, name: 3 } } })!;
    expect(Object.keys(m.printers!)).toEqual(["ok"]);
    expect(m.invalid).toEqual({ printers: { bad: { ...A, name: 3 } } });
  });
});

describe("saved quotes", () => {
  const start = (): void => { load("ok", { settings: (s) => ({ ...s, printers: two }) }); S.store.plates = mixed(); };
  test("keep each plate's printer, reopen unedited and ignore later changes to the list", async () => {
    start();
    const price = S.selected.value;
    const q = (await saveQuote())!;
    expect(q.plates.map((p) => p.printer)).toEqual([{ id: "Snapmaker U1", name: "Snapmaker U1", ...slicedOn(HOST) }, { id: "printer-2", name: "Big one", ...slicedOn(BAMBU_HOST) }]);
    expect(isSavedQuote(JSON.parse(JSON.stringify(q)))).toBe(true);
    S.store.settings = { ...S.store.settings, printers: { "Snapmaker U1": { ...A, watts: 999, acquisitionMinor: 1 } } };
    S.resetDraft();
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(S.selected.value).toEqual(price);
    expect(Object.values(S.derived.value.printers).map((p) => [p.name, p.watts])).toEqual([["Snapmaker U1", 100], ["Big one", 300]]);
  });
  test("with today's settings each plate is priced again with its own printer", async () => {
    start();
    const q = (await saveQuote())!;
    S.store.settings = { ...S.store.settings, printers: { ...two, "printer-2": { ...B, watts: 500 } } };
    openQuote(q.id);
    useCurrentSettings();
    expect(S.derived.value.quoteInput.costs.machine.wattsW10).toBe(1000);
    expect(S.derived.value.quoteInput.plates[1]!.machine).toEqual({ wattsW10: 5000, acquisitionCents: 900000, lifetimeHours: 3000 });
    expect(await saveQuote()).toMatchObject({ id: q.id });
    expect(isDirty()).toBe(false);
    expect(isSavedQuote(JSON.parse(JSON.stringify(S.store.quotes.find((x) => x.id === q.id))))).toBe(true);
    useCurrentSlice();
    expect(S.derived.value.printers[1]!.watts).toBe(500);
  });
  test("a plate and the input that disagree on the printer are not a readable quote", async () => {
    start();
    const q = JSON.parse(JSON.stringify(await saveQuote())) as SavedQuote;
    q.input.plates[1]!.machine!.wattsW10 = 1;
    expect(isSavedQuote(q)).toBe(false);
    delete q.input.plates[1]!.machine;
    expect(isSavedQuote(q)).toBe(false);
  });
  test("one saved before plates named their printer stays as it was saved", () => {
    start();
    const old = JSON.parse(JSON.stringify({ ...S.store.quotes[0] })) as SavedQuote;
    expect(old.plates.some((p) => p.printer || p.machine)).toBe(false);
    S.acceptQuotes([old]);
    openQuote(old.id);
    expect(isDirty()).toBe(false);
  });
  test("editing or adding an entry on an open quote keeps every plate on its printer", async () => {
    start();
    const entry = { name: "Box", grams: 10, seconds: 3600, material: "PLA", priceMinor: 1000, color: null, pieces: 1 };
    const at = putManual(S.store, entry, null, "BRL");
    S.setPlateControl(at, { printer: { id: "printer-2", slice: "" } });
    const q = (await saveQuote())!;
    openQuote(q.id);
    putManual(S.store, { ...entry, name: "Lid" }, at, "BRL");
    expect(S.derived.value.printers[at]).toMatchObject({ name: "Big one", watts: 300 });
    expect(S.derived.value.quoteInput.plates[at]!.machine).toEqual(q.input.plates[at]!.machine);
  });
});

describe("the page", () => {
  const open = async (el: Element | null): Promise<HTMLElement[]> => { (el as HTMLElement).click(); await nextTick(); await nextTick(); return [...document.querySelectorAll<HTMLElement>(".oui-menu [role=menuitem]")]; };
  const press = async (items: HTMLElement[], text: string): Promise<void> => { const i = items.find((x) => txt(x) === text)!; (i.querySelector("a") ?? i).click(); await nextTick(); };
  test("a plate names its printer, takes another and goes back to the slice's", async () => {
    load("printers");
    const el = await show(PlateList);
    const chips = () => [...el.querySelectorAll("[data-testid=plate-printer]")];
    expect(chips().map(txt)).toEqual(["Snapmaker U1", "Prusa back room", "Bambu Lab X1 Carbon"]);
    expect([...el.querySelectorAll(".card")].map((c) => txt(c).includes("Not in your printers"))).toEqual([false, false, true]);
    await press(await open(chips()[0]!), "Prusa back room");
    expect(chips().map(txt)[0]).toBe("Prusa back room");
    expect(S.derived.value.quoteInput.costs.machine.wattsW10).toBe(1500);
    await press(await open(chips()[0]!), "The one it was sliced for");
    expect(chips().map(txt)[0]).toBe("Snapmaker U1");
  });
  test("the price names the printer to add, and one click counts its wear", async () => {
    load("printers");
    const el = await show(PriceFlags);
    const flag = () => el.querySelector<HTMLElement>('[data-flag^="printerUnlisted"]');
    expect(txt(flag())).toContain("Bambu Lab X1 Carbon is not in your printers: its wear is not counted.");
    expect(txt(el)).not.toContain("Not counted yet"); // said once
    flag()!.querySelector("button")!.click();
    await nextTick();
    expect(S.store.settings.printers["Bambu Lab X1 Carbon"]).toEqual({ watts: null, acquisitionMinor: null, lifetimeHours: null });
    expect(flag()).toBeNull();
    expect(S.derived.value.notCounted).toEqual([]);
  });
  test("the costs show every printer with its plates; Set goes to the one with no price", async () => {
    load("printers", { settings: (s) => ({ ...s, printers: { ...s.printers, "Bambu Lab X1 Carbon": { watts: 90, acquisitionMinor: 0, lifetimeHours: 5000 } } }) });
    S.setSectionOpen("machine", true);
    const el = await show(MachineSection);
    expect([...el.querySelectorAll("[data-machine-printer]")].map(txt)).toEqual(["Snapmaker U1Plate 1", "Prusa back roomPlate 2", "Bambu Lab X1 CarbonPlate 3"]);
    const field = el.querySelector<HTMLInputElement>("#field-acquisitionMinor")!;
    expect(el.querySelectorAll("#field-acquisitionMinor")).toHaveLength(1);
    field.value = "3000"; field.dispatchEvent(new Event("input", { bubbles: true })); await nextTick();
    expect(S.store.settings.printers["Bambu Lab X1 Carbon"]!.acquisitionMinor).toBe(300000);
    expect(S.derived.value.notCounted).toEqual([]);
  });
  test("a manual entry is made on a printer of the list, whatever OrcaSlicer selects next", async () => {
    load("printers");
    S.store.plates = [];
    await show(ManualEntryDialog);
    openManualEntry(); await nextTick(); await nextTick();
    const set = async (id: string, v: string) => { const f = document.querySelector<HTMLInputElement>(`#${id}`)!; f.value = v; f.dispatchEvent(new Event("input", { bubbles: true })); await nextTick(); };
    expect(txt(document.querySelector("[data-testid=manual-printer]"))).toContain("Snapmaker U1");
    await set("me-hours", "2");
    document.querySelector<HTMLElement>("[data-testid=manual-save]")!.click(); await nextTick();
    expect(S.derived.value.printers[0]!.name).toBe("Snapmaker U1");
    S.store.host = BAMBU_HOST;
    expect(S.derived.value.printers[0]!.name).toBe("Snapmaker U1");
  });
});
