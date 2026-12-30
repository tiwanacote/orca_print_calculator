// Two powers per printer, picked from the material of each plate, and a cold bed that lowers either one (docs/ux.md §5.1).
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";

const call = vi.fn();
vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: (...a: unknown[]) => call(...a) }));

import MachineSection from "../src/components/costs/MachineSection.vue";
import PrinterDialog from "../src/components/settings/PrinterDialog.vue";
import { runsHot } from "../src/engine/materialHeat";
import { computeQuote } from "../src/engine/quote";
import { setLocale } from "../src/i18n";
import { HOST, plates, settings } from "../src/mock/fixtures";
import { migrateSettings, newDraft } from "../src/state/defaults";
import { deriveQuote, type Derived } from "../src/state/derive";
import { isDirty } from "../src/state/dirty";
import { powerOf } from "../src/state/printers";
import { openQuote, saveQuote, useCurrentSettings } from "../src/state/quotes";
import * as S from "../src/state/store";
import type { HostPlate, PrinterProfile, SavedQuote, Settings } from "../src/state/types";
import { isSavedQuote } from "../src/state/validate";
import { load, mount, txt } from "./priceKit";

const ONE: PrinterProfile = { watts: 100, acquisitionMinor: 400000, lifetimeHours: 4000 };
const TWO: PrinterProfile = { ...ONE, hotWatts: 200, coldBedBp: 1500 };
/** A plate that prints these materials with the bed at `bedTemp`. */
const plate = (index: number, materials: (string | null)[], bedTemp?: number | null): HostPlate => {
  const { bedTemp: _b, ...p } = plates()[1]!;
  return { ...p, index, ...(bedTemp === undefined ? {} : { bedTemp }), slots: materials.map((material, k) => ({ ...p.slots[0]!, n: k + 1, material })) };
};
const derive = (list: HostPlate[], printer: PrinterProfile = TWO): Derived => {
  const s = settings({ printers: { "Snapmaker U1": printer } });
  return deriveQuote({ settings: s, draft: newDraft(s), plates: list, host: HOST, spoolman: { filaments: [], spools: [] }, spooler: null, currency: "BRL" });
};
const watts = (materials: (string | null)[], bedTemp?: number | null, printer?: PrinterProfile): number => derive([plate(0, materials, bedTemp)], printer).quoteInput.costs.machine.wattsW10 / 10;

let mounted: ReturnType<typeof mount>[] = [];
const show = async (...a: Parameters<typeof mount>): Promise<HTMLElement> => { const m = mount(...a); mounted.push(m); await nextTick(); return m.root; };
beforeEach(() => {
  setLocale("en");
  call.mockReset();
  call.mockImplementation((cmd: string, args: { quotes?: SavedQuote[]; settings?: Settings }) => Promise.resolve(cmd === "save_quotes" ? { quotes: args.quotes } : cmd === "save_settings" ? { settings: args.settings } : {}));
});
afterEach(() => { mounted.forEach((m) => { m.app.unmount(); m.root.remove(); }); mounted = []; document.body.innerHTML = ""; });

describe("which materials need heat", () => {
  test.each(["ABS", "abs+", "ABS-GF", "ASA", "ASA-Aero", "HIPS", "PA", "PA6-CF", "PA12", "PAHT-CF", "PPA-CF", "PC", "PC-ABS", "PP", "PPS-CF", "PEEK", "Nylon", "Náilon", "Support for ABS"])("%s", (m) => expect(runsHot(m)).toBe(true));
  test.each(["PLA", "PLA+", "PLA-CF", "PLA-AERO", "PETG", "PETG-CF", "PET-CF", "PCTG", "PCL", "TPU", "TPU 95A", "PVA", "BVOH", "PHA", "SBS", "Wood", "", null, undefined])("not %s", (m) => expect(runsHot(m)).toBe(false));
});

describe("the power of a plate", () => {
  test("PLA and similar use one, ABS and similar the other", () => {
    expect([["PLA"], ["PETG"], ["TPU"], ["PLA", "PETG"]].map((m) => watts(m, 65))).toEqual([100, 100, 100, 100]);
    expect([["ABS"], ["PA6-CF"], ["PC"]].map((m) => watts(m, 100))).toEqual([200, 200, 200]);
  });
  test("one material that needs heat is enough", () => expect(watts(["PLA", "ABS"], 100)).toBe(200));
  test("a cold bed lowers either one by the percentage", () => {
    expect([watts(["PLA"], 35), watts(["PLA"], 45), watts(["PLA"], 0), watts(["ABS"], 40)]).toEqual([85, 85, 85, 170]);
    expect([watts(["PLA"], 46), watts(["PLA"], 55)]).toEqual([100, 100]);
  });
  test("what the plate does not say changes nothing", () => {
    expect([watts([null], 65), watts([], 65), watts(["PLA"], null), watts(["PLA"])]).toEqual([100, 100, 100, 100]);
  });
  test("with neither entered every plate has the power it had before", () => {
    expect([watts(["PLA"], 35, ONE), watts(["ABS"], 100, ONE), watts(["ABS"], 100, { ...TWO, hotWatts: null }), watts(["PLA"], 35, { ...TWO, coldBedBp: null })]).toEqual([100, 100, 100, 100]);
    expect(derive([plate(0, ["ABS"], 100), plate(1, ["PLA"], 35)], ONE).quoteInput.plates.some((p) => "machine" in p)).toBe(false);
  });
  test("the suggested power is lowered too, and a damaged percentage never turns it negative", () => {
    expect(powerOf({ watts: 95, hotWatts: null, coldBedBp: 1250 }, plate(0, ["PLA"], 35)).watts).toBe(83.1);
    expect(watts(["PLA"], 35, { ...TWO, coldBedBp: 99999 })).toBe(10);
    expect(watts(["PLA"], 35, { ...TWO, coldBedBp: -500 })).toBe(100);
    expect(watts(["ABS"], 90, { ...TWO, hotWatts: 0 })).toBe(100);
  });
  test("each plate pays its own energy, and the wear stays the same", () => {
    const list = [plate(0, ["PLA"], 65), plate(1, ["ABS"], 100), plate(2, ["PLA"], 35)];
    const lines = (p: PrinterProfile) => { const r = computeQuote(derive(list, p).quoteInput); if (!r.ok) throw new Error("no price"); return Object.fromEntries(r.lines.map((l) => [l.id, l.perOrder])); };
    const q = derive(list).quoteInput;
    expect([q.costs.machine.wattsW10, ...q.plates.slice(1).map((p) => p.machine?.wattsW10)]).toEqual([1000, 2000, 850]);
    expect(Math.abs(lines(TWO).energy! - (q.plates[0]!.seconds / 3600) * 0.385 * 95)).toBeLessThanOrEqual(1);
    expect(lines(TWO).energy).toBeGreaterThan(lines(ONE).energy!);
    expect(lines(TWO).depreciation).toBe(lines(ONE).depreciation);
  });
});

describe("saved", () => {
  test("both fields survive the file, older profiles gain nothing, a damaged one is set aside", () => {
    const m = migrateSettings({ printers: { one: ONE, two: TWO, cleared: { ...TWO, hotWatts: null }, bad: { ...TWO, hotWatts: "200" } } })!;
    expect(m.printers).toEqual({ one: ONE, two: TWO, cleared: { ...TWO, hotWatts: null } });
    expect(m.printers!.one).not.toHaveProperty("hotWatts");
    expect(m.invalid).toEqual({ printers: { bad: { ...TWO, hotWatts: "200" } } });
  });
  test("a quote keeps the power it used, and with today's printers it is picked again", async () => {
    load("power");
    const price = S.selected.value;
    const q = (await saveQuote())!;
    expect(isSavedQuote(JSON.parse(JSON.stringify(q)))).toBe(true);
    expect(q.plates.map((p) => p.bedTemp)).toEqual([65, 100, 35]);
    S.store.settings = { ...S.store.settings, printers: { "Snapmaker U1": { ...TWO, watts: 300, hotWatts: 500 } } };
    S.resetDraft();
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(S.selected.value).toEqual(price);
    expect(Object.values(S.derived.value.printers).map((p) => p.power.watts)).toEqual([120, 210, 102]);
    useCurrentSettings();
    expect(Object.values(S.derived.value.printers).map((p) => p.power.watts)).toEqual([300, 500, 255]);
  });
});

describe("the page", () => {
  const type = async (f: HTMLInputElement, v: string): Promise<void> => { f.value = v; f.dispatchEvent(new Event("input", { bubbles: true })); await nextTick(); };
  test("the costs say which power each plate used and why", async () => {
    load("power");
    S.setSectionOpen("machine", true);
    const el = await show(MachineSection);
    expect(txt(el.querySelector("[data-power-used]"))).toBe("Power used: Plate 1, 120 W (PLA) · Plate 2, 210 W (ABS) · Plate 3, 102 W (PLA, cold bed)");
    expect(txt(el)).toContain("A cold bed lowers the figures entered by x %");
  });
  test("a printer with one power says nothing more", async () => {
    load("printers");
    S.setSectionOpen("machine", true);
    expect((await show(MachineSection)).querySelector("[data-power-used]")).toBeNull();
  });
  test("an open quote shows only the power each plate was priced with", async () => {
    load("power");
    const q = (await saveQuote())!;
    openQuote(q.id);
    S.setSectionOpen("machine", true);
    const el = await show(MachineSection);
    expect([...el.querySelectorAll("[data-machine-printer]")].map(txt)).toEqual(["Snapmaker U1Plate 1", "Snapmaker U1Plate 2", "Snapmaker U1Plate 3"]);
    expect(txt(el)).not.toContain("Power with ABS");
    expect(txt(el)).toContain("Average power");
  });
  test("the window saves both, and an empty field goes back to one power", async () => {
    load("ok");
    await show(PrinterDialog, { printerId: "Snapmaker U1" });
    await nextTick();
    const saved = () => S.store.settings.printers["Snapmaker U1"]!;
    const hot = document.querySelector<HTMLInputElement>("#printer-hot")!, cold = document.querySelector<HTMLInputElement>("#printer-cold")!;
    expect([hot.value, cold.value]).toEqual(["", ""]);
    await type(hot, "210");
    await type(cold, "15");
    expect(saved()).toMatchObject({ watts: 120, hotWatts: 210, coldBedBp: 1500 });
    await type(hot, "");
    await type(cold, "");
    expect(saved()).toMatchObject({ watts: 120, hotWatts: null, coldBedBp: null });
  });
});
