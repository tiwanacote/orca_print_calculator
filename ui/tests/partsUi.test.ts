// A quote by parts on the page: automatic mode, corrections, the Parts table, saving and reopening, the customer sheet and the CSV.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { nextTick, type App } from "vue";
import PlateList from "../src/components/plates/PlateList.vue";
import BatchTable from "../src/components/price/BatchTable.vue";
import OrderControls from "../src/components/price/OrderControls.vue";
import PartsTable from "../src/components/price/PartsTable.vue";
import PricePanel from "../src/components/price/PricePanel.vue";
import QuotePreview from "../src/components/quotes/QuotePreview.vue";
import { m } from "../src/components/price/priceState";
import type { QuoteOk } from "../src/engine/quote";
import { countedPlates, plates as uncounted } from "../src/mock/fixtures";
import { createMockHost } from "../src/mock/host";
import { exportText, sheetFor } from "../src/quoteFlow";
import { buildQuoteListCsv } from "../src/quoteCsv";
import { isDirty } from "../src/state/dirty";
import { filamentShortages, planOf } from "../src/state/extrasDemand";
import { setLocale } from "../src/i18n";
import { openQuote, saveQuote, useCurrentSlice } from "../src/state/quotes";
import { parseQuotes } from "../src/state/validate";
import { derived, patchDraft, result, setPart, setPlateControl, setPlates, setSectionOpen, store } from "../src/state/store";
import type { SavedQuote, Settings } from "../src/state/types";
import SectionsArea from "../src/views/SectionsArea.vue";
import { en, load, mount, txt } from "./priceKit";

let app: App | null = null;
let root: HTMLElement | null = null;
const show = async (c: Parameters<typeof mount>[0]): Promise<HTMLElement> => {
  app?.unmount(); root?.remove();
  const x = mount(c); app = x.app; root = x.root; await nextTick(); return x.root;
};
const SKU = "5b1f0c2a9d3e", CLIP = "a07c44e1b6f2", OTHER = "c93e5d7f1a48";
beforeEach(() => { en(); window.orca = createMockHost("ok"); });
afterEach(() => { app?.unmount(); root?.remove(); app = null; root = null; delete window.orca; });

const r = (): QuoteOk => { const x = result.value; if (!x.ok) throw new Error("expected a quote"); return x; };
const part = (key: string) => r().parts!.find((p) => p.key === key)!;
const sold = (key: string) => { const c = part(key).channels.find((x) => x.id === derived.value.selectedChannelId)!; if (!c.ok) throw new Error("no price"); return c; };
const cell = (el: HTMLElement, key: string, name: string) => txt(el.querySelector(`[data-part="${key}"] [data-cell=${name}] > :last-child`));
const type = async (input: HTMLInputElement, v: string) => { input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })); await nextTick(); };
/** Labor of R$ 1.000 an hour for 60 minutes, and nothing else to pay: the plate costs R$ 1.000 whatever its size. */
const flat = (s: Settings): Settings => ({
  ...s, printers: {}, channels: [s.channels[0]!], comparedChannelIds: ["direct"], defaultChannelId: "direct",
  defaults: { ...s.defaults, energyPerKwh: "0", laborPerHourMinor: 120000, laborMinutes: 60, setupMinutes: 0, failureBp: 0, depreciationEnabled: false, maintenancePerHourMinor: 0, fixedPerPrintHourMinor: 0, targetMarkupBp: 5000, pretty: "none", minOrderMinor: 0 },
});

describe("which mode a quote starts in", () => {
  test("every plate holds one part: by parts, with the pieces on the plates as the quantity", () => {
    load("partsMany");
    expect(derived.value.mode).toBe("parts");
    expect(derived.value.quoteInput.parts).toEqual([{ key: SKU, name: "SKU 3-452", quantity: 24 }, { key: CLIP, name: "Clip", quantity: 30 }]);
  });
  test("a mixed plate, or plates nobody counted: by plates; leaving the mixed plate out brings parts back", () => {
    load("partsMixed");
    expect(derived.value.mode).toBe("plate");
    setPlateControl(1, { include: false });
    expect(derived.value.mode).toBe("parts");
    load("ok");
    expect(derived.value.mode).toBe("plate");
  });
  test("the choice of the user stays, whatever the plates become", async () => {
    load("parts");
    const el = await show(PlateList);
    const options = [...el.querySelectorAll<HTMLElement>("[role=radio]")];
    expect(options.map(txt)).toEqual(["Plate", "Part"]);
    expect(options.map((o) => o.getAttribute("aria-checked"))).toEqual(["false", "true"]);
    options[0]!.click(); await nextTick();
    expect(derived.value.mode).toBe("plate");
    setPlates(countedPlates(["sku", "clip"]));
    expect(derived.value.mode).toBe("plate");
  });
});

describe("the Parts table", () => {
  test("price, quantity, profit and both totals in one row; an hour of printing under the name", async () => {
    load("parts", { settings: flat });
    store.draft.overrides = {};
    const el = await show(PartsTable);
    expect(cell(el, SKU, "price")).toBe(m(sold(SKU).price));
    const qty = el.querySelector<HTMLInputElement>("[data-part] .stepper-input")!;
    expect(qty.value).toBe("12");
    const each = sold(SKU).price;
    await type(qty, "50");
    expect(sold(SKU).price).toBe(each); // the price of a piece does not move with the quantity
    expect(cell(el, SKU, "total")).toBe(m(each * 50));
    expect(cell(el, SKU, "profit")).toBe(m(sold(SKU).profit));
    expect(cell(el, SKU, "totalProfit")).toBe(m(sold(SKU).orderProfit));
    // 12 pieces take 6 h, so 50 take 25 h
    expect(part(SKU).printSeconds).toBe(25 * 3600);
    expect(txt(el.querySelector("[data-part] .small"))).toBe(`12 per plate · sale ${m(Math.round((each * 50) / 25))}/h · profit ${m(sold(SKU).profitPerPrintHour!)}/h`);
    expect(txt(el.querySelector("[data-part-total] [data-cell=total] strong"))).toBe(m(each * 50));
  });
  test("a name is typed freely, and an empty one is the detected name again", async () => {
    load("parts");
    const el = await show(PartsTable);
    const name = el.querySelector<HTMLInputElement>("[data-part-name]")!;
    expect(name.value).toBe("SKU 3-452");
    await type(name, "Parte SKU 3-452 ");
    expect(name.value).toBe("Parte SKU 3-452 ");
    expect(derived.value.quoteInput.parts![0]!.name).toBe("Parte SKU 3-452");
    await type(name, "");
    expect(name.value).toBe(""); // not refilled under the cursor
    name.dispatchEvent(new Event("blur")); await nextTick();
    expect(name.value).toBe("SKU 3-452");
  });
  test("the box charges whole plates: 50 pieces of 12 per plate pay 5 plates", async () => {
    load("parts");
    setPart(SKU, { quantity: 50 });
    const el = await show(PartsTable);
    const alone = part(SKU);
    expect(txt(el.querySelector("[data-testid=spare-note]"))).toBe("10 spare pieces. Not counted in the price or the profit.");
    el.querySelector<HTMLInputElement>("[data-testid=charge-spares] input")!.click(); await nextTick();
    expect(txt(el.querySelector("[data-testid=spare-note]"))).toBe("10 spare pieces. Cost included in the price.");
    expect(part(SKU)).toMatchObject({ runs: 5, sparePieces: 10 });
    expect(part(SKU).unitCost).toBeGreaterThan(alone.unitCost);
  });
  test("with no price the parts stay on screen, to correct the quantity", async () => {
    load("parts");
    setPlateControl(0, { include: true });
    setPart(SKU, { quantity: 0 }); // only a hand-made draft can hold it
    const el = await show(PartsTable);
    expect(result.value.ok).toBe(false);
    expect(cell(el, SKU, "price")).toBe("—");
    expect(el.querySelector("[data-part-total]")).toBeNull();
  });
});

describe("the plates by parts", () => {
  const listed = (el: HTMLElement) => [...el.querySelectorAll("[data-testid=plate-parts]")].map((x) => [...x.querySelectorAll("li")].map((li) => [...li.children].map(txt)));
  test("each card lists its parts with their pieces, in both modes, and none of it can be typed", async () => {
    load("partsMixed");
    const el = await show(PlateList), both = [[["SKU 3-452", "12 pieces"]], [["SKU 5-210", "4 pieces"], ["Clip", "10 pieces"]]];
    expect(listed(el)).toEqual(both);
    patchDraft({ mode: "parts" }); await nextTick();
    expect(listed(el)).toEqual(both);
    expect(el.querySelectorAll(".stepper-input")).toHaveLength(0); // no pieces, no copies, no pieces per run
  });
  test("the count changes only with a new slice", async () => {
    load("parts");
    const el = await show(PlateList), unit = part(SKU).unitCost;
    setPlateControl(0, { pieces: 6 }); // a count typed while Orca had none is not used over Orca's
    expect(part(SKU).perRun).toBe(12);
    const next = countedPlates(["sku"]);
    next[0]!.parts = [{ ...next[0]!.parts![0]!, pieces: 6 }];
    setPlates(next); await nextTick();
    expect(listed(el)).toEqual([[["SKU 3-452", "6 pieces"]]]);
    expect(part(SKU).unitCost).toBeGreaterThan(unit * 1.9);
  });
  test("a mixed plate says how its cost is split, only by parts", async () => {
    load("partsMixed");
    const el = await show(PlateList);
    expect(el.querySelector("[data-testid=plate-mixed]")).toBeNull();
    patchDraft({ mode: "parts" }); await nextTick();
    expect([...el.querySelectorAll("[data-testid=plate-mixed]")].map(txt)).toEqual(["This plate mixes parts: its cost is split by volume. Differences in infill or supports are not counted. For an exact cost, put each part on its own plate."]);
    expect(part(CLIP)).toMatchObject({ mixed: true, byCount: false, perRun: 10 });
  });
  test("plates nobody counted are one part each, named and counted by hand", async () => {
    load("ok");
    patchDraft({ mode: "parts" });
    const el = await show(PlateList);
    expect(el.querySelectorAll("[data-testid=plate-uncounted]")).toHaveLength(3);
    await type(el.querySelector<HTMLInputElement>("input[aria-label='Pieces of Plate 1 on plate 1']")!, "8");
    setPart("plate:0", { name: "Bracket", quantity: 40 });
    expect(part("plate:0")).toMatchObject({ name: "Bracket", quantity: 40, perRun: 8, plates: [0] });
    expect(part("plate:1")).toMatchObject({ name: "", quantity: 1 });
  });
});

describe("the price panel by parts", () => {
  test("shows the whole order; the single quantity and the batch rows give way to the table", async () => {
    load("partsMany");
    setPart(SKU, { quantity: 50 });
    let el = await show(PricePanel);
    expect(txt(el)).toContain("Suggested price · whole order");
    const total = sold(SKU).orderTotal + sold(CLIP).orderTotal;
    expect(txt(el.querySelector("[data-testid=hero-price]"))).toBe(m(total));
    el = await show(OrderControls);
    expect(el.querySelector(".oc-qty")).toBeNull();
    expect(el.querySelector("[data-testid=charge-spares]")).toBeNull();
    el = await show(BatchTable);
    expect(el.querySelector("table")).toBeNull();
    el = await show(SectionsArea);
    expect(txt(el.querySelector("[data-row=costTotal]"))).toBe(`Cost of this order${m(r().orderCost)}`);
    expect(txt(el.querySelector("[data-section=filament] .sec-sum"))).toBe("1 filament"); // no weight: there is no one piece
  });
  test("a part sold at a loss is named", async () => {
    load("partsMany", { draft: (d) => ({ ...d, discountTiers: [{ minQty: 30, discountBp: 9000 }] }) });
    const el = await show(PricePanel);
    expect(txt(el.querySelector("[data-flag=belowBreakEven]"))).toMatch(/Below break-even on Online store: Clip −R\$\d+\.\d\d\./);
  });
});

describe("saving, reopening and slicing again", () => {
  const save = async (): Promise<SavedQuote> => {
    const q = await saveQuote();
    if (!q) throw new Error("not saved");
    return parseQuotes(JSON.parse(JSON.stringify([q]))).quotes[0]!;
  };
  test("a saved quote opens as it was, unchanged, with its names, quantities and counts", async () => {
    load("partsMany");
    setPart(SKU, { name: "Parte SKU 3-452", quantity: 50 });
    patchDraft({ spares: "charge" });
    const q = await save(), price = r().orderCost;
    expect(q.input).toMatchObject({ mode: "parts", spares: "charge", laborPer: "plate" });
    expect(q.summary.quantity).toBe(80); // the clips were never typed: the 30 on the plate
    store.quotes = [q];
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(r().orderCost).toBe(price);
    expect(part(SKU)).toMatchObject({ name: "Parte SKU 3-452", quantity: 50 });
    expect(part(CLIP).perRun).toBe(30);
    setPart(CLIP, { quantity: 31 });
    expect(isDirty()).toBe(true);
  });
  test("a new slice keeps names and quantities by part, and brings its own counts", () => {
    load("partsMany");
    setPart(SKU, { quantity: 50 });
    const again = countedPlates(["sku", "clip"]);
    again[1]!.parts = [{ ...again[1]!.parts![0]!, pieces: 40 }];
    setPlates(again);
    expect(part(SKU)).toMatchObject({ quantity: 50, perRun: 12 });
    expect(part(CLIP)).toMatchObject({ quantity: 40, perRun: 40 });
  });
  test("a resized part (another key, the same name) keeps what was typed for it", () => {
    load("parts");
    setPart(SKU, { quantity: 50 });
    const next = countedPlates(["sku"]);
    next[0]!.parts = [{ ...next[0]!.parts![0]!, key: "feedfeedfeed", volumeMm3: 12000 }];
    setPlates(next);
    expect(derived.value.quoteInput.parts).toEqual([{ key: "feedfeedfeed", name: "SKU 3-452", quantity: 50 }]);
  });
  test("a quote saved by plates before parts existed keeps its mode and numbers until the box is touched", async () => {
    load("ok", { draft: (d) => ({ ...d, unitsPerSet: 4, quantity: 10, calculation: { calc: 8 } }) });
    const q = await save();
    expect(q.input.mode).toBeUndefined();
    expect("spares" in q.input || "laborPer" in q.input).toBe(false);
    const cost = r().orderCost;
    store.quotes = [q]; store.plates = countedPlates(["sku"]);
    openQuote(q.id);
    expect(derived.value.mode).toBe("plate");
    expect(r().orderCost).toBe(cost);
    expect(r().sparePieces).toBe(2);
    setSectionOpen("labor", true);
    const el = await show(SectionsArea);
    expect(txt(el)).toContain("Hands-on time per run");
    patchDraft({ spares: "ignore" });
    expect(r().orderCost).toBeLessThan(cost);
  });
  test("the pieces typed for a plate nobody counted come back with the quote, also over the current slice", async () => {
    load("ok", { draft: (d) => ({ ...d, mode: "parts" }) });
    setPlateControl(0, { pieces: 8 });
    setPart("plate:0", { name: "Bracket", quantity: 40 });
    const q = await save();
    store.quotes = [q];
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(part("plate:0")).toMatchObject({ name: "Bracket", quantity: 40, perRun: 8 });
    useCurrentSlice();
    expect(part("plate:0")).toMatchObject({ name: "Bracket", quantity: 40, perRun: 8 });
  });
  test("using the current slice in an open quote by parts keeps its quantities", async () => {
    load("parts");
    setPart(SKU, { quantity: 50 });
    const q = await save();
    store.quotes = [q];
    openQuote(q.id);
    useCurrentSlice();
    expect(part(SKU).quantity).toBe(50);
    expect(derived.value.mode).toBe("parts");
  });
});

describe("stock and the state after saving", () => {
  const need = () => filamentShortages(derived.value.quoteInput, { 0: [{ slot: { n: 1 }, filamentId: 1 }], 1: [{ slot: { n: 1 }, filamentId: 1 }] }, { filaments: [{ id: 1, name: "PLA" }], spools: [{ id: 1, filamentId: 1, archived: false, remainingWeight: 0 }] })[0]!.needG;
  test("50 of 12 per plate use their share of the plates, or 5 whole ones when the spares are charged", () => {
    load("parts");
    setPart(SKU, { quantity: 50 });
    expect(need()).toBeCloseTo((142 * 50) / 12, 2);
    expect(planOf(derived.value.quoteInput)).toEqual({ pieces: 50, copies: 5, runs: 1 }); // five prints, the last one partial
    patchDraft({ spares: "charge" });
    expect(need()).toBeCloseTo(142 * 5, 2);
    expect(planOf(derived.value.quoteInput)).toEqual({ pieces: 60, copies: 5, runs: 1 });
  });
  test("a mixed plate is printed as often as its neediest part asks", () => {
    load("partsMixed", { draft: (d) => ({ ...d, mode: "parts", spares: "charge", plates: { 0: { include: false, copies: 1 } } }) });
    setPart(OTHER, { quantity: 50 }); setPart(CLIP, { quantity: 20 });
    expect(planOf(derived.value.quoteInput)).toEqual({ pieces: 13 * 14, copies: 13, runs: 1 }); // 50 at 4 per plate: 13 plates of 4 + 10
    expect(need()).toBeCloseTo(62 * 13, 2);
  });
  test("right after saving there is nothing to save, and a change of mode is a change", async () => {
    load("partsMany");
    await saveQuote();
    expect(isDirty()).toBe(false);
    patchDraft({ mode: "plate" });
    expect(isDirty()).toBe(true);
    patchDraft({ mode: "parts" });
    expect(isDirty()).toBe(false);
  });
});

describe("what leaves the app", () => {
  const save = async (): Promise<SavedQuote> => (await saveQuote())!;
  test("the customer sheet: concept, quantity, unit price and amount of every part, whatever the detail level", async () => {
    load("partsMany");
    setPart(SKU, { name: "Parte SKU 3-452", quantity: 50 });
    const q = await save();
    for (const itemized of [true, false]) {
      const model = sheetFor(q, itemized)!;
      expect(model.itemized).toBe(false);
      expect(model.rows.map((x) => [x.key, x.label, x.qty, x.unit, x.amount])).toEqual([
        [`part:${SKU}`, "Parte SKU 3-452", "50", m(sold(SKU).price), m(sold(SKU).orderTotal)],
        [`part:${CLIP}`, "Clip", "30", m(sold(CLIP).price), m(sold(CLIP).orderTotal)],
      ]);
      expect(model.quantity).toBe("80");
    }
    for (const templateId of ["classic", "modern", "compact"]) {
      const html = exportText({ ...q, details: { templateId } }, "html")!.text;
      expect(html).toContain("Parte SKU 3-452");
      expect(html).toContain(m(sold(SKU).orderTotal));
      expect(html).not.toContain("Plate 1");
    }
  });
  test("a part's own row on the sheet can be renamed for this customer", async () => {
    load("parts");
    const q = await save();
    expect(sheetFor(q, false, { rows: { [`part:${SKU}`]: { label: "Soporte", material: "PLA" } } })!.rows[0]).toMatchObject({ label: "Soporte", material: "PLA" });
  });
  test("the only part with no name takes the quote's title, not the plate's number", async () => {
    load("ok", { draft: (d) => ({ ...d, title: "Soporte de pared", mode: "parts", plates: { 1: { include: false, copies: 1 }, 2: { include: false, copies: 1 } } }) });
    store.plates = uncounted();
    expect(sheetFor(await save())!.rows.map((x) => x.label)).toEqual(["Soporte de pared"]);
  });
  test("the preview offers no detail level by parts", async () => {
    load("parts");
    const el = await show(QuotePreview);
    expect(el.querySelector(".toolbar [role=radiogroup]")).toBeNull();
    expect(txt(el)).toContain("SKU 3-452");
  });
  test("the CSV: rows of each part with its own quantity, and the order's amounts only for the rest", async () => {
    load("partsMany");
    setPart(SKU, { quantity: 50 });
    const q = await save();
    const rows = exportText(q, "csv")!.text.trim().split("\r\n").map((x) => x.split(","));
    const of = (kind: string) => rows.filter((x) => x[7] === kind).map((x) => [x[6], x[8], x[9], x[10]]);
    const money = (n: number) => (n / 100).toFixed(2);
    expect(of("part")).toEqual([["50", "SKU 3-452", money(sold(SKU).price), money(sold(SKU).orderTotal)], ["30", "Clip", money(sold(CLIP).price), money(sold(CLIP).orderTotal)]]);
    expect(of("price")).toEqual([["80", "Subtotal", "", money(sold(SKU).orderTotal + sold(CLIP).orderTotal)]]);
    expect(of("plate_labor")).toEqual([]);
    const sum = (kinds: string[]) => rows.filter((x) => kinds.includes(x[7]!)).reduce((s, x) => s + Math.round(Number(x[10]) * 100), 0);
    expect(sum(["price"]) - sum(["fee", "tax", "cost_total"])).toBe(sum(["profit"]));
    expect(sum(["part_profit"])).toBe(sum(["profit"]));
    expect(Math.abs(sum(["plate"]) + sum(["cost"]) - sum(["cost"]) - r().lines.filter((l) => l.id !== "setup").reduce((s, l) => s + l.perOrder, 0))).toBeLessThanOrEqual(80);
  });
  test("the quote list leaves the unit price empty with several parts, and gives it with one", async () => {
    load("partsMany");
    const many = await save();
    load("parts");
    const one = await save();
    const cells = buildQuoteListCsv([many, one], () => true).trim().split("\r\n").slice(1).map((x) => x.split(","));
    expect(cells[0]!.slice(6, 8)).toEqual(["54", ""]);
    expect(cells[1]!.slice(6, 8)).toEqual(["12", (sold(SKU).price / 100).toFixed(2)]);
  });
});

test("Spanish wording of the choice the user makes", async () => {
  setLocale("es");
  load("parts");
  expect(txt(await show(PlateList))).toContain("Presupuestar por");
  expect(txt(await show(PartsTable))).toContain("Contemplar piezas perdidas");
});
