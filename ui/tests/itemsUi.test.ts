// A quote by products and loose parts on the page: what enters by itself, the Quote panel, the product window, extras for one row,
// saving and reopening, the customer sheet and the CSV.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { nextTick, type App } from "vue";
import ExtrasEditor from "../src/components/costs/ExtrasEditor.vue";
import ManualEntryDialog from "../src/components/plates/ManualEntryDialog.vue";
import PlateList from "../src/components/plates/PlateList.vue";
import BatchTable from "../src/components/price/BatchTable.vue";
import OrderControls from "../src/components/price/OrderControls.vue";
import PricePanel from "../src/components/price/PricePanel.vue";
import QuoteItems from "../src/components/price/QuoteItems.vue";
import QuotePreview from "../src/components/quotes/QuotePreview.vue";
import PricingDefaults from "../src/components/settings/PricingDefaults.vue";
import { m } from "../src/components/price/priceState";
import type { QuoteOk } from "../src/engine/quote";
import { clearToasts, toastList } from "@orca-plugins/ui-foundation/src/components/toast";
import { countedPlates, HOST, plates as uncounted } from "../src/mock/fixtures";
import { createMockHost } from "../src/mock/host";
import { exportBlock, exportText, sheetFor } from "../src/quoteFlow";
import { buildQuoteListCsv } from "../src/quoteCsv";
import { isDirty } from "../src/state/dirty";
import { filamentShortages, planOf } from "../src/state/extrasDemand";
import { setLocale } from "../src/i18n";
import { closeManualEntry, openManualEntry } from "../src/state/manual";
import { closeProduct } from "../src/state/productDialog";
import { openQuote, saveQuote, useCurrentSlice } from "../src/state/quotes";
import { parseQuotes } from "../src/state/validate";
import { derived, holdRow, patchDraft, quoteItems, quotePart, result, saveProduct, setPlateControl, setPlates, setRow, setSectionOpen, store } from "../src/state/store";
import type { QuoteExtra, SavedQuote, Settings } from "../src/state/types";
import SectionsArea from "../src/views/SectionsArea.vue";
import { byPlates, en, load, mount, txt } from "./priceKit";
import { choose, optionLabels, settle } from "./pv";
import { noWear } from "./saleKit";

let app: App | null = null;
let root: HTMLElement | null = null;
const show = async (c: Parameters<typeof mount>[0]): Promise<HTMLElement> => {
  app?.unmount(); root?.remove();
  const x = mount(c); app = x.app; root = x.root; await nextTick(); return x.root;
};
const SKU = "5b1f0c2a9d3e", CLIP = "a07c44e1b6f2", OTHER = "c93e5d7f1a48", SIDE = "51de00000001", BASE = "ba5e00000001", LAMP = "prod:1a0000000001";
const loose = (key: string) => `part:${key}`;
beforeEach(() => { en(); clearToasts(); window.orca = createMockHost("ok"); });
afterEach(() => { closeProduct(); closeManualEntry(); app?.unmount(); root?.remove(); app = null; root = null; delete window.orca; document.body.innerHTML = ""; });

const r = (): QuoteOk => { const x = result.value; if (!x.ok) throw new Error("expected a quote"); return x; };
const item = (id: string) => r().items!.find((p) => p.id === id)!;
const sold = (id: string) => { const c = item(id).channels.find((x) => x.id === derived.value.selectedChannelId)!; if (!c.ok) throw new Error("no price"); return c; };
const cell = (el: HTMLElement, id: string, name: string) => txt(el.querySelector(`[data-item="${id}"] [data-cell=${name}] > :last-child`));
/** What a line of an opened row costs and puts into the price. */
const figures = (li: Element) => ["cost", "share"].map((c) => txt(li.querySelector(`[data-cell=${c}] dd`)));
const type = async (input: HTMLInputElement, v: string) => { input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })); await nextTick(); };
const press = async (el: Element | null | undefined) => { if (!el) throw new Error("nothing to press"); (el as HTMLElement).click(); await nextTick(); };
const ids = () => quoteItems.value.rows.map((x) => x.id);
const organizer = (over: Partial<Parameters<typeof saveProduct>[0]> = {}) => saveProduct({ id: "prod:org", name: "Desk organizer", quantity: 10, of: [{ key: SIDE, name: "Side", units: 2 }, { key: BASE, name: "Base", units: 1 }], ...over });
/** Labor of R$ 1.000 an hour for 60 minutes, and nothing else to pay: every plate costs R$ 1.200 whatever its size. Markup 50%. */
const flat = (s: Settings): Settings => ({
  ...s, printers: { [HOST.printerModel!]: noWear() }, channels: [s.channels[0]!], comparedChannelIds: ["direct"], defaultChannelId: "direct",
  defaults: { ...s.defaults, energyPerKwh: "0", laborPerHourMinor: 120000, laborMinutes: 60, setupMinutes: 0, failureBp: 0, maintenancePerHourMinor: 0, fixedPerPrintHourMinor: 0, targetMarkupBp: 5000, pretty: "none", minOrderMinor: 0 },
});
const free = () => { store.draft.overrides = {}; for (const p of store.plates) p.slots = []; for (const p of store.plates) p.consumption = "zero"; };

describe("after slicing", () => {
  test("a plate with several parts starts as a product, the others as loose parts with the pieces on them", async () => {
    load("products");
    const el = await show(QuoteItems);
    expect(ids()).toEqual([loose(SIDE), loose(BASE), LAMP]);
    const names = [...el.querySelectorAll<HTMLInputElement>("[data-item-name]")];
    expect(names.map((x) => [x.value, x.placeholder])).toEqual([["Side", "Side"], ["Base", "Base"], ["", "Product 1"]]);
    expect([...el.querySelectorAll("[data-kind]")].map((x) => x.getAttribute("data-kind"))).toEqual(["part", "part", "product"]);
    expect([...el.querySelectorAll<HTMLInputElement>(".stepper-input")].map((x) => x.value)).toEqual(["12", "6", "1"]);
    expect(txt(el.querySelector(`[data-item="${LAMP}"] .small`))).toBe("Made of: 1 × Lamp foot + 2 × Lamp arm + 1 × Shade + 4 × Hinge");
    expect(txt(el.querySelector(`[data-item="${loose(SIDE)}"] .small`))).toBe("loose part · 12 per plate");
  });
  test("the setting changes what enters, and nothing the user already touched", async () => {
    load("products");
    setRow(LAMP, { quantity: 3 });
    const el = await show(PricingDefaults);
    expect((await optionLabels(el))).toEqual(["A plate with several parts is one product", "Every part is quoted on its own", "Nothing until I choose"]);
    await choose(el, "Nothing until I choose");
    expect(store.settings.quoteStart).toBe("empty");
    expect(quoteItems.value.rows.map((x) => [x.id, x.quantity])).toEqual([[LAMP, 3]]);
    expect(quoteItems.value.unquoted.map((p) => p.name)).toEqual(["Side", "Base"]);
  });
  test("with nothing chosen it says what to do, and each part can be added", async () => {
    load("products", { settings: (s) => ({ ...s, quoteStart: "empty" }) });
    const el = await show(QuoteItems);
    expect(txt(el.querySelector("[data-testid=items-empty]"))).toBe("Nothing quoted yet. Build a product or add loose parts.");
    expect(el.querySelector("table")).toBeNull();
    expect(el.querySelectorAll("[data-unquoted]")).toHaveLength(6);
    await press(el.querySelector(`[data-unquoted="${BASE}"] button`));
    expect(ids()).toEqual([loose(BASE)]);
    await press(el.querySelector("[data-testid=items-add-all]"));
    expect(ids()).toHaveLength(6);
    expect(el.querySelector("[data-testid=items-unquoted]")).toBeNull();
    store.draft = { ...store.draft, rows: undefined };
    expect(txt((await show(PricePanel)).querySelector("[data-testid=hero-sentence]"))).toBe("Add a product or a part to the quote.");
  });
});

describe("the Quote panel", () => {
  test("price, quantity, profit and both totals in one row; an hour of printing under the name", async () => {
    load("parts", { settings: flat });
    const el = await show(QuoteItems), id = loose(SKU);
    expect(cell(el, id, "price")).toBe(m(sold(id).price));
    const qty = el.querySelector<HTMLInputElement>("[data-item] .stepper-input")!, each = sold(id).price;
    await type(qty, "50");
    expect(sold(id).price).toBe(each); // the price of a piece does not move with the quantity
    expect(cell(el, id, "total")).toBe(m(each * 50));
    expect(cell(el, id, "profit")).toBe(m(sold(id).profit));
    expect(cell(el, id, "totalProfit")).toBe(m(sold(id).orderProfit));
    expect(item(id).printSeconds).toBe(25 * 3600); // 12 pieces take 6 h, so 50 take 25 h
    expect(txt(el.querySelector("[data-item] .small"))).toBe("loose part · 12 per plate");
    expect(txt(el.querySelector("[data-item-total] [data-cell=total] dd"))).toBe(m(each * 50));
    expect(el.textContent).not.toMatch(/spare|run/i); // it quotes, it does not plan the production
  });
  test("a name is typed freely, and an empty one is the detected name again", async () => {
    load("parts");
    const el = await show(QuoteItems), name = el.querySelector<HTMLInputElement>("[data-item-name]")!;
    await type(name, "Parte SKU 3-452 ");
    expect(name.value).toBe("Parte SKU 3-452 ");
    expect(derived.value.quoteInput.items![0]!.name).toBe("Parte SKU 3-452");
    await type(name, "");
    expect(name.value).toBe(""); // not refilled under the cursor
    name.dispatchEvent(new Event("blur")); await nextTick();
    expect(name.value).toBe("SKU 3-452");
  });
  test("a product opens to what each part costs and puts into its price, for the shop only", async () => {
    load("products", { settings: flat }); free(); organizer();
    const el = await show(QuoteItems);
    expect(el.querySelector("[data-testid=item-parts]")).toBeNull();
    const toggle = el.querySelector("[data-item='prod:org'] [data-testid=item-toggle]")!;
    await press(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const rows = [...el.querySelectorAll("[data-testid=item-parts] li")].map((li) => [txt(li.querySelector("strong")), ...figures(li)]);
    // 12 sides and 6 bases, each plate R$ 1.200: 100 and 200 each
    expect(rows).toEqual([["2 × Side", m(10000), m(30000)], ["1 × Base", m(20000), m(30000)]]);
    expect(cell(el, "prod:org", "price")).toBe(m(60000));
    expect(cell(el, "prod:org", "total")).toBe(m(600000));
    expect(txt(el.querySelector("[data-testid=item-parts]"))).toContain("Only you see this.");
  });
  test("a part is sold loose too, or no longer, from the product that takes it, which stays as it was", async () => {
    load("products", { settings: flat }); free();
    const el = await show(QuoteItems), FOOT = "1a0000000001", chip = () => el.querySelector(`[data-item="${LAMP}"] [data-part="${FOOT}"] [data-testid=item-also-loose]`)!;
    await press(el.querySelector(`[data-item="${LAMP}"] [data-testid=item-toggle]`));
    const lamp = item(LAMP), before = ids();
    expect([txt(chip()), chip().getAttribute("aria-pressed")]).toEqual(["Sell it loose too", "false"]);
    await press(chip());
    expect(ids()).toEqual([...before, loose(FOOT)]); // the product the plate made by itself does not come apart
    expect(item(LAMP).parts).toEqual(lamp.parts);
    expect(chip().getAttribute("aria-pressed")).toBe("true");
    await press(chip());
    expect(ids()).toEqual(before);
    expect(chip().getAttribute("aria-pressed")).toBe("false");
    toastList.list[toastList.list.length - 1]!.action!.run(); await nextTick();
    expect(ids()).toContain(loose(FOOT));
  });
  test("each extra of a product, and each cost of the order, has its own line in what the product opens to", async () => {
    load("products", { settings: flat }); free(); organizer();
    const extra = (key: string, label: string, over: Partial<QuoteExtra> = {}): QuoteExtra => ({ key, label, unitMinor: 1000, qtyE3: 1000, per: "piece", ...over });
    patchDraft({ extras: [extra("s", "Screw", { qtyE3: 4000, item: "prod:org" }), extra("n", "Nut", { unitMinor: 500 }), extra("l", "Lamp cord", { item: LAMP }), extra("b", "Box", { per: "order", unitMinor: 10000 })] });
    const el = await show(QuoteItems);
    await press(el.querySelector("[data-item='prod:org'] [data-testid=item-toggle]"));
    const lines = [...el.querySelectorAll("[data-item='prod:org'] [data-other]")].map((li) => [txt(li.querySelector("strong")), txt(li.querySelector(".oui-meta")), figures(li)[0]]);
    expect(lines).toEqual([["4 × Screw", "Extra", m(1000)], ["1 × Nut", "Extra", m(500)], ["1 × Box", "Once per order", m(10000)]]);
    const tones = [...el.querySelectorAll("[data-item='prod:org'] [data-testid=item-parts] li > .oui-icon, [data-item='prod:org'] [data-part] .sub-icon")].map((x) => x.getAttribute("data-tone"));
    expect(tones).toEqual([null, null, "violet", "violet", "violet"]); // the two parts, then the extras
    // what every line puts in adds up to the price of one
    const amounts = [...el.querySelectorAll("[data-item='prod:org'] [data-testid=item-parts] li")].map((li) => Number(figures(li)[1]!.replace(/\D/g, "")));
    expect(amounts.reduce((x, y) => x + y, 0)).toBe(sold("prod:org").price);
  });
  test("a loose part opens the same way, to its printing and to what else its price has", async () => {
    load("products", { settings: flat }); free();
    const id = loose(SIDE), at = `[data-item="${id}"]`, el = await show(QuoteItems), toggle = () => el.querySelector(`${at} [data-testid=item-toggle]`);
    expect(toggle()!.getAttribute("aria-label")).toBe("What is in the price of Side");
    patchDraft({ extras: [{ key: "s", label: "Screw", unitMinor: 1000, qtyE3: 4000, per: "piece", item: id }] }); await nextTick();
    await press(toggle());
    const lines = (of = at) => [...el.querySelectorAll(`${of} [data-testid=item-parts] li`)].map((li) => [txt(li.querySelector("strong")), ...figures(li)]);
    expect(lines()).toEqual([["1 × Side", m(10000), m(15000)], ["4 × Screw", m(1000), m(6000)]]); // markup 50%
    expect(sold(id).price).toBe(21000);
    expect(txt(el.querySelector(`${at} [data-testid=item-parts]`))).toContain("shows the part alone");
    expect(el.querySelector(`${at} [data-testid=item-also-loose]`)).toBeNull();
    const base = `[data-item="${loose(BASE)}"]`;
    await press(el.querySelector(`${base} [data-testid=item-toggle]`));
    expect(lines(base)).toEqual([["1 × Base", m(20000), m(30000)]]); // the extra is not for this one
    patchDraft({ extras: [{ key: "b", label: "Box", unitMinor: 1000, qtyE3: 1000, per: "order" }] }); await nextTick();
    expect(lines().map((x) => x[0])).toEqual(["1 × Side", "1 × Box"]); // the order's costs are in it too
  });
  test("says the plate a part is from, or the plates", async () => {
    load("partsMany"); saveProduct({ id: "prod:kit", name: "Kit", quantity: 1, of: [{ key: SKU, name: "SKU 3-452", units: 1 }, { key: CLIP, name: "Clip", units: 2 }] });
    const el = await show(QuoteItems);
    await press(el.querySelector("[data-item='prod:kit'] [data-testid=item-toggle]"));
    expect([SKU, CLIP].map((k) => txt(el.querySelector(`[data-item='prod:kit'] [data-part="${k}"] .sub-who .oui-meta`)))).toEqual(["Plates: 1, 3", "Plate: 2"]);
  });
  const dlg = (what: "cancel" | "confirm") => document.querySelector(`button[data-dlg=${what}]`);
  test("breaking a product up asks first: Cancel leaves it as it was", async () => {
    load("products"); organizer();
    const el = await show(QuoteItems), before = JSON.stringify(store.draft.rows), button = el.querySelector("[data-item='prod:org'] [data-testid=item-drop]");
    await press(button);
    const box = document.querySelector<HTMLElement>("[role=dialog]")!;
    expect(txt(box)).toContain("Break up Desk organizer");
    expect(txt(box.querySelector("[data-testid=item-split-ask]"))).toBe("Are you sure you want to break up the product and have its parts go back to loose?");
    expect(JSON.stringify(store.draft.rows)).toBe(before);
    await press(dlg("cancel")); await settle();
    expect(document.querySelector("[data-testid=item-split-ask]")).toBeNull();
    expect(JSON.stringify(store.draft.rows)).toBe(before);
    expect(toastList.list).toHaveLength(0);
  });
  test("breaking a product up frees its parts; Undo brings it back, unless the rows changed since", async () => {
    load("products"); organizer();
    const el = await show(QuoteItems), before = JSON.stringify(store.draft.rows);
    const breakUp = async () => { await press(el.querySelector("[data-item='prod:org'] [data-testid=item-drop]")); await press(dlg("confirm")); await settle(); };
    await breakUp();
    expect(ids().slice(0, 2)).toEqual([loose(SIDE), loose(BASE)]);
    expect((document.activeElement as HTMLElement).dataset.testid).toBe("product-add"); // the pressed button is gone
    expect(toastList.list[0]!.title).toBe("Desk organizer was broken up");
    toastList.list[0]!.action!.run(); await nextTick();
    expect(JSON.stringify(store.draft.rows)).toBe(before);
    await breakUp();
    setRow(loose(SIDE), { quantity: 7 });
    toastList.list.find((x) => x.title === "Desk organizer was broken up")!.action!.run(); await nextTick();
    expect(ids()).not.toContain("prod:org");
    expect(quoteItems.value.rows.find((x) => x.id === loose(SIDE))!.quantity).toBe(7);
  });
  test("a loose part taken out is listed as not quoted and costs nothing", async () => {
    load("products");
    const el = await show(QuoteItems), all = r().orderCost;
    await press(el.querySelector(`[data-item="${loose(SIDE)}"] [data-testid=item-drop]`));
    expect(txt(el.querySelector("[data-testid=items-unquoted]"))).toContain("Side 12 pieces");
    expect(r().orderCost).toBeLessThan(all);
    expect(exportBlock()).toBe("");
  });
  test("a product with a part missing says which one, and there is no price until it is fixed", async () => {
    load("products"); organizer();
    setPlateControl(1, { include: false });
    const el = await show(QuoteItems);
    expect(txt(el.querySelector("[data-testid=item-missing]"))).toBe("Missing from the plates: Base. Include the plate again or edit the product.");
    expect(result.value.ok).toBe(false);
    expect(cell(el, "prod:org", "price")).toBe("—");
    expect(el.querySelector("[data-item-total]")).toBeNull();
    expect(txt((await show(PricePanel)).querySelector("[data-testid=hero-sentence]"))).toBe("A product is missing one of its parts. Fix it in the Quote panel to see a price.");
    setPlateControl(1, { include: true });
    expect(sold("prod:org").price).toBeGreaterThan(0);
  });
});

describe("the product window", () => {
  const dialog = () => document.querySelector<HTMLElement>("[role=dialog]")!;
  const by = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const units = (key: string) => dialog().querySelector<HTMLInputElement>(`[data-part="${key}"] .stepper-input`)!;
  const start = async () => { const el = await show(QuoteItems); await press(el.querySelector("[data-testid=product-add]")); await settle(); return el; };
  test("a product with parts of two plates: name, quantity, units of each, with its cost and price while building", async () => {
    load("products", { settings: flat }); free();
    const el = await start();
    expect([...dialog().querySelectorAll(".pd-plate h3")].map(txt)).toEqual(["Plate 1", "Plate 2", "Plate 3"]);
    by("product-save").click(); await nextTick();
    expect(txt(by("product-error"))).toBe("Choose at least one part.");
    await type(dialog().querySelector<HTMLInputElement>("[data-testid=product-name] input, input[data-testid=product-name]")!, "Ordenador de escritorio");
    await type(dialog().querySelector<HTMLInputElement>(".pd-qty .stepper-input")!, "10");
    await type(units(SIDE), "2"); await type(units(BASE), "1");
    expect(by("product-error")).toBeNull();
    expect(txt(by("product-figures"))).toBe(`Cost ${m(40000)} · Price ${m(60000)}`);
    by("product-save").click(); await settle();
    const id = ids()[0]!;
    expect(ids()).toEqual([id, LAMP]); // its parts are no longer loose
    expect(id).toMatch(/^prod:/);
    expect(item(id)).toMatchObject({ name: "Ordenador de escritorio", quantity: 10, unitCost: 40000 });
    expect(cell(el, id, "total")).toBe(m(600000));
  });
  test("a whole plate in one click, also over a second plate with the same part", async () => {
    load("partsMany"); // 12 SKU, 30 clips, 12 SKU
    await start();
    const whole = [...dialog().querySelectorAll<HTMLElement>("[data-testid=product-whole]")];
    whole[0]!.click(); await nextTick();
    expect(units(SKU).value).toBe("12");
    whole[2]!.click(); await nextTick();
    expect(units(SKU).value).toBe("24");
    whole[2]!.click(); await nextTick();
    expect([units(SKU).value, units(CLIP).value]).toEqual(["24", "0"]);
  });
  test("editing shows what it has, keeps its row, and a missing part can be taken out", async () => {
    load("products"); organizer();
    setPlateControl(0, { include: false });
    const el = await show(QuoteItems);
    await press(el.querySelector("[data-item='prod:org'] [data-testid=item-edit]")); await settle();
    expect(txt(dialog())).toContain("Edit product");
    expect(txt(by("product-gone"))).toContain("Side");
    expect(units(BASE).value).toBe("1");
    by("product-gone").querySelector("button")!.click(); await nextTick();
    await type(units(BASE), "4");
    by("product-save").click(); await settle();
    expect(quoteItems.value.rows.find((x) => x.id === "prod:org")).toMatchObject({ name: "Desk organizer", quantity: 10, parts: [{ key: BASE, units: 4 }] });
  });
  test("a part another product keeps says so", async () => {
    load("products"); organizer();
    await start();
    expect(txt(dialog().querySelector(`[data-part="${SIDE}"]`))).toContain("already in Desk organizer");
    expect(txt(dialog().querySelector("[data-part='1a0000000001']"))).not.toContain("already in"); // the automatic one gives its parts up
  });
});

describe("the plates", () => {
  const listed = (el: HTMLElement) => [...el.querySelectorAll("[data-testid=plate-parts]")].map((x) => [...x.querySelectorAll("li")].map((li) => [...li.children].map(txt)));
  test("each card lists its parts with their pieces; no mode, no copies, no pieces per run", async () => {
    load("partsMixed");
    const el = await show(PlateList);
    expect(listed(el)).toEqual([[["SKU 3-452", "12 pieces"]], [["SKU 5-210", "4 pieces"], ["Clip", "10 pieces"]]]);
    expect(el.querySelectorAll(".stepper-input, [role=radio]")).toHaveLength(0);
  });
  test("the count changes only with a new slice", async () => {
    load("parts");
    const el = await show(PlateList), unit = item(loose(SKU)).unitCost;
    setPlateControl(0, { pieces: 6 }); // a count typed while Orca had none is not used over Orca's
    expect(item(loose(SKU)).parts[0]!.perRun).toBe(12);
    const next = countedPlates(["sku"]);
    next[0]!.parts = [{ ...next[0]!.parts![0]!, pieces: 6 }];
    setPlates(next); await nextTick();
    expect(listed(el)).toEqual([[["SKU 3-452", "6 pieces"]]]);
    expect(item(loose(SKU)).unitCost).toBeGreaterThan(unit * 1.9);
  });
  test("a mixed plate says how its cost is split, unless one product takes it whole", async () => {
    load("partsMixed");
    const el = await show(PlateList);
    expect(el.querySelector("[data-testid=plate-mixed]")).toBeNull();
    saveProduct({ id: `prod:${OTHER}`, name: "", quantity: 1, of: [{ key: OTHER, name: "SKU 5-210", units: 1 }] }); await nextTick();
    expect([...el.querySelectorAll("[data-testid=plate-mixed]")].map(txt)).toEqual(["This plate mixes parts: its cost is split by volume. Differences in infill or supports are not counted. For an exact cost, put each part on its own plate."]);
    expect(item(loose(CLIP)).parts[0]).toMatchObject({ mixed: true, byCount: false, perRun: 10 });
  });
  test("plates nobody counted are one part each, with the pieces typed on the plate", async () => {
    load("ok");
    const el = await show(PlateList);
    expect(el.querySelectorAll("[data-testid=plate-uncounted]")).toHaveLength(3);
    await type(el.querySelector<HTMLInputElement>("input[aria-label='Pieces of Plate 1 on plate 1']")!, "8");
    setRow(loose("plate:0"), { name: "Bracket", quantity: 40 });
    expect(item(loose("plate:0"))).toMatchObject({ name: "Bracket", quantity: 40, parts: [{ perRun: 8, plates: [0] }] });
    expect(item(loose("plate:1"))).toMatchObject({ name: "", quantity: 1 });
  });
  test("a manual entry says its color and how many pieces its weight and time are for, and goes into a product", async () => {
    load("empty");
    await show(ManualEntryDialog); openManualEntry(); await settle();
    const input = (sel: string) => document.querySelector<HTMLInputElement>(sel)!;
    await type(input("[data-testid=manual-name] input, input[data-testid=manual-name]"), "Knob");
    await type(input("#me-grams"), "60"); await type(input("#me-hours"), "2");
    await type(input("#me-pieces"), "4");
    await press(document.querySelector("[data-testid=manual-color-add]"));
    await press(document.querySelector("[data-testid=manual-save]")); await settle();
    const [p] = store.plates;
    expect(p!.parts).toMatchObject([{ name: "Knob", pieces: 4 }]);
    expect(p!.slots[0]!.color).toBe("#ffffff");
    const key = p!.parts![0]!.key;
    expect(quoteItems.value.rows).toMatchObject([{ id: loose(key), quantity: 4, product: false }]);
    saveProduct({ id: "prod:k", name: "Drawer", quantity: 2, of: [{ key, name: "Knob", units: 2 }] });
    expect(ids()).toEqual(["prod:k"]);
    expect(item("prod:k").parts[0]).toMatchObject({ units: 2, perRun: 4 });
  });
});

describe("extras for one row", () => {
  const screw: QuoteExtra = { key: "s", label: "Screw", unitMinor: 100, qtyE3: 4000, per: "piece" };
  const target = (el: HTMLElement) => el.querySelector<HTMLElement>("[data-testid=extra-target]");
  test("each piece is charged on every row until one is chosen; the choice survives a change of the setting", async () => {
    load("products"); organizer();
    patchDraft({ extras: [screw] });
    const bare = item(LAMP).unitCost, el = await show(ExtrasEditor);
    expect(await optionLabels(target(el)!)).toEqual(["Every product and loose part", "Desk organizer", "Product 2", "Each printed plate", "Once per order"]);
    await choose(target(el)!, "Product 2");
    expect(store.draft.extras[0]!.item).toBe(LAMP);
    expect(item(LAMP).unitCost).toBe(bare);
    expect(item("prod:org").otherCost).toBe(0);
    store.settings = { ...store.settings, quoteStart: "parts" };
    expect(ids()).toContain(LAMP);
    await choose(target(el)!, "Every product and loose part");
    expect("item" in store.draft.extras[0]!).toBe(false);
  });
  test("a single row is offered too; going to a plate or to the order lets go of the row", async () => {
    load("parts"); patchDraft({ extras: [screw] });
    const id = quoteItems.value.rows[0]!.id, el = await show(ExtrasEditor), name = (await optionLabels(target(el)!))[1]!;
    await choose(target(el)!, name);
    expect(store.draft.extras[0]).toEqual({ ...screw, item: id });
    await choose(target(el)!, "Each printed plate");
    expect(store.draft.extras[0]).toEqual({ ...screw, per: "plate" });
    await choose(target(el)!, name);
    expect(store.draft.extras[0]).toEqual({ ...screw, item: id });
    await choose(target(el)!, "Once per order");
    expect(store.draft.extras[0]).toEqual({ ...screw, per: "order" });
  });
  test("a quote from before products keeps the three it had", async () => {
    load("products"); patchDraft({ extras: [screw], byPlates: true });
    expect(await optionLabels(target(await show(ExtrasEditor))!)).toEqual(["Each piece", "Each printed plate", "Once per order"]);
  });
  test("when its row is gone it is not charged, says so, and nothing is sent until it is settled", async () => {
    load("products"); organizer(); holdRow(LAMP);
    patchDraft({ extras: [{ ...screw, item: "prod:org" }] });
    expect(exportBlock()).toBe("");
    store.draft.rows = store.draft.rows!.filter((x) => x.id !== "prod:org");
    const el = await show(ExtrasEditor);
    expect(txt(el.querySelector("[data-testid=extra-lost]"))).toBe("What this extra was for is gone, so it is not charged. Choose another one.");
    expect(r().lines.find((l) => l.id === "extras")?.perOrder ?? 0).toBe(0);
    expect(exportBlock()).toBe("quote.blockedExtra");
    expect(txt((await show(PricePanel)).querySelector("[data-flag^=extraLost]"))).toContain("Screw: what it was for is no longer in the quote");
    await choose(target(await show(ExtrasEditor))!, "Every product and loose part");
    expect(exportBlock()).toBe("");
  });
});

describe("the price panel", () => {
  test("shows the whole order; the single quantity and the batch rows give way to the table", async () => {
    load("partsMany");
    setRow(loose(SKU), { quantity: 50 });
    let el = await show(PricePanel);
    expect(txt(el)).toContain("Suggested price · whole order");
    expect(txt(el.querySelector("[data-testid=hero-price]"))).toBe(m(sold(loose(SKU)).orderTotal + sold(loose(CLIP)).orderTotal));
    el = await show(OrderControls);
    expect(el.querySelector(".oc-qty")).toBeNull();
    el = await show(BatchTable);
    expect(el.querySelector("table")).toBeNull();
    el = await show(SectionsArea);
    expect(txt(el.querySelector("[data-row=costTotal]"))).toBe(`Cost of this order${m(r().orderCost)}`);
    expect(txt(el.querySelector("[data-section=filament] .sec-sum"))).toBe("1 filament"); // no weight: there is no one piece
  });
  test("a row sold at a loss is named", async () => {
    load("partsMany", { draft: (d) => ({ ...d, discountTiers: [{ minQty: 30, discountBp: 9000 }] }) });
    expect(txt((await show(PricePanel)).querySelector("[data-flag=belowBreakEven]"))).toMatch(/Below break-even on Online store: Clip −R\$\d+\.\d\d\./);
  });
});

const save = async (): Promise<SavedQuote> => {
  const q = await saveQuote();
  if (!q) throw new Error("not saved");
  return parseQuotes(JSON.parse(JSON.stringify([q]))).quotes[0]!;
};

describe("saving, reopening and slicing again", () => {
  test("a saved quote opens as it was, with its products, quantities, what was left out and its numbers", async () => {
    load("products"); organizer();
    setRow(LAMP, { name: "Lamp", quantity: 3 });
    quotePart(SIDE); setRow(loose(SIDE), { quantity: 5 });
    const q = await save(), cost = r().orderCost, rows = JSON.stringify(quoteItems.value.rows.map((x) => ({ ...x, touched: true })));
    expect(q.input).toMatchObject({ mode: "items" });
    expect(q.summary.quantity).toBe(18);
    expect(isDirty()).toBe(false); // right after saving there is nothing to save
    store.quotes = [q];
    store.settings = { ...store.settings, quoteStart: "empty" };
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(r().orderCost).toBe(cost);
    expect(JSON.stringify(quoteItems.value.rows)).toBe(rows);
    setRow("prod:org", { quantity: 11 });
    expect(isDirty()).toBe(true);
  });
  test("what a saved quote leaves out stays out", async () => {
    load("products", { settings: (s) => ({ ...s, quoteStart: "empty" }) }); organizer();
    const q = await save();
    store.quotes = [q]; store.settings = { ...store.settings, quoteStart: "product" };
    openQuote(q.id);
    expect(ids()).toEqual(["prod:org"]);
    expect(isDirty()).toBe(false);
  });
  test("a new slice keeps names and quantities, and brings its own counts", () => {
    load("partsMany");
    setRow(loose(SKU), { quantity: 50 });
    const again = countedPlates(["sku", "clip"]);
    again[1]!.parts = [{ ...again[1]!.parts![0]!, pieces: 40 }];
    setPlates(again);
    expect(item(loose(SKU))).toMatchObject({ quantity: 50, parts: [{ perRun: 12 }] });
    expect(item(loose(CLIP))).toMatchObject({ quantity: 40, parts: [{ perRun: 40 }] });
  });
  test("a resized part (another key, the same name) keeps what was typed for it", () => {
    load("products"); organizer();
    const next = countedPlates(["sides", "bases"]);
    next[0]!.parts = [{ ...next[0]!.parts![0]!, key: "feedfeedfeed", volumeMm3: 12000 }];
    setPlates(next);
    expect(derived.value.quoteInput.items).toEqual([{ id: "prod:org", name: "Desk organizer", quantity: 10, of: [{ key: "feedfeedfeed", units: 2 }, { key: BASE, units: 1 }] }]);
  });
  test("a quote from before products keeps its numbers, and moves to rows with the current slice", async () => {
    load("ok", { draft: byPlates({ unitsPerSet: 1, quantity: 10 }) });
    store.plates = store.plates.slice(0, 1);
    const q = await save(), cost = r().orderCost;
    expect([q.input.mode, q.input.items]).toEqual([undefined, undefined]);
    store.quotes = [q]; store.plates = countedPlates(["sku"]);
    openQuote(q.id);
    expect(derived.value.items).toBeNull();
    expect(r().orderCost).toBe(cost);
    setSectionOpen("labor", true);
    expect(txt(await show(SectionsArea))).toContain("Hands-on time per run");
    expect((await show(OrderControls)).querySelector(".oc-qty")).not.toBeNull();
    useCurrentSlice();
    expect(quoteItems.value.rows).toMatchObject([{ id: loose(SKU), quantity: 10 }]);
    expect((await show(OrderControls)).querySelector(".oc-qty")).toBeNull();
  });
  test("the pieces typed for a plate nobody counted come back with the quote, also over the current slice", async () => {
    load("ok");
    setPlateControl(0, { pieces: 8 });
    setRow(loose("plate:0"), { name: "Bracket", quantity: 40 });
    const q = await save();
    store.quotes = [q];
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    const bracket = { name: "Bracket", quantity: 40, parts: [{ perRun: 8 }] };
    expect(item(loose("plate:0"))).toMatchObject(bracket);
    useCurrentSlice();
    expect(item(loose("plate:0"))).toMatchObject(bracket);
  });
});

describe("stock", () => {
  const need = () => filamentShortages(derived.value.quoteInput, { 0: [{ slot: { n: 1 }, filamentId: 1 }], 1: [{ slot: { n: 1 }, filamentId: 1 }] }, { filaments: [{ id: 1, name: "PLA" }], spools: [{ id: 1, filamentId: 1, archived: false, remainingWeight: 0 }] })[0]!.needG;
  test("10 products of 2 sides and 1 base use their share of the plates; an extra per plate counts every print", () => {
    load("products", { settings: (s) => ({ ...s, quoteStart: "empty" }) }); organizer();
    expect(need()).toBeCloseTo((357 * 20) / 12 + (305 * 10) / 6, 2);
    expect(planOf(derived.value.quoteInput)).toMatchObject({ pieces: 10, copies: 2 + 2, runs: 1 });
  });
});

describe("what leaves the app", () => {
  test("the customer sheet: one row per product or loose part, and never what a product is made of", async () => {
    load("products", { draft: (d) => ({ ...d, title: "Office" }) }); organizer();
    setRow(LAMP, { name: "Desk lamp", quantity: 2 });
    const q = await save();
    for (const itemized of [true, false]) {
      const model = sheetFor(q, itemized)!;
      expect(model.itemized).toBe(false);
      expect(model.rows.map((x) => [x.key, x.label, x.qty, x.unit, x.amount])).toEqual([
        ["prod:org", "Desk organizer", "10", m(sold("prod:org").price), m(sold("prod:org").orderTotal)],
        [LAMP, "Desk lamp", "2", m(sold(LAMP).price), m(sold(LAMP).orderTotal)],
      ]);
      expect(model.quantity).toBe("12");
    }
    for (const templateId of ["classic", "modern", "compact"]) {
      const html = exportText({ ...q, details: { templateId } }, "html")!.text;
      expect(html).toContain("Desk organizer");
      expect(html).toContain(m(sold("prod:org").orderTotal));
      for (const inside of ["Side", "Base", "Lamp foot", "Hinge", "Plate 1"]) expect(html, templateId).not.toContain(inside);
    }
    expect(sheetFor(q, false, { rows: { "prod:org": { label: "Organizador", material: "PLA" } } })!.rows[0]).toMatchObject({ label: "Organizador", material: "PLA" });
  });
  test("the only row with no name takes the quote's title, not the plate's number", async () => {
    load("ok", { draft: (d) => ({ ...d, title: "Soporte de pared", plates: { 1: { include: false, copies: 1 }, 2: { include: false, copies: 1 } } }) });
    store.plates = uncounted();
    expect(sheetFor(await save())!.rows.map((x) => x.label)).toEqual(["Soporte de pared"]);
  });
  test("the preview offers no detail level", async () => {
    load("parts");
    const el = await show(QuotePreview);
    expect(el.querySelector(".toolbar [role=radiogroup]")).toBeNull();
    expect(txt(el)).toContain("SKU 3-452");
  });
  test("the CSV, for the shop: each row with its quantity, its parts, and the order's amounts for the rest", async () => {
    load("products"); organizer();
    const q = await save();
    const rows = exportText(q, "csv")!.text.trim().split("\r\n").map((x) => x.split(","));
    const of = (kind: string) => rows.filter((x) => x[7] === kind).map((x) => [x[6], x[8], x[9], x[10]]);
    const money = (n: number) => (n / 100).toFixed(2);
    expect(of("item")).toEqual([["10", "Desk organizer", money(sold("prod:org").price), money(sold("prod:org").orderTotal)], ["1", "Product 2", money(sold(LAMP).price), money(sold(LAMP).orderTotal)]]);
    expect(of("item_part").map((x) => x[1])).toEqual(expect.arrayContaining([expect.stringContaining("Side"), expect.stringContaining("Base"), expect.stringContaining("Hinge")]));
    expect(of("price")).toEqual([["11", "Subtotal", "", money(sold("prod:org").orderTotal + sold(LAMP).orderTotal)]]);
    const sum = (kinds: string[]) => rows.filter((x) => kinds.includes(x[7]!)).reduce((s, x) => s + Math.round(Number(x[10]) * 100), 0);
    expect(sum(["price"]) - sum(["fee", "tax", "cost_total"])).toBe(sum(["profit"]));
    expect(sum(["item_profit"])).toBe(sum(["profit"]));
  });
  test("in the CSV the parts add up to their product's cost and the plates to the order's, to the cent", async () => {
    load("products"); organizer(); // 20 sides and 10 bases: neither plate is used a whole number of times
    const read = async () => {
      const rows = exportText(await save(), "csv")!.text.trim().split("\r\n").map((x) => x.split(","));
      return (kind: string, item = "") => rows.filter((x) => x[7] === kind && x[8]!.startsWith(item)).reduce((s, x) => s + Math.round(Number(x[10]) * 100), 0);
    };
    const sum = await read();
    expect(sum("item_part", "Desk organizer /")).toBe(sum("item_cost", "Desk organizer"));
    expect(sum("item_part", "Product 2 /")).toBe(sum("item_cost", "Product 2"));
    expect(sum("plate")).toBe(sum("cost_total"));
    patchDraft({ extras: [{ key: "x1", label: "Magnet", unitMinor: 105, qtyE3: 2000, per: "piece", item: "prod:org" }] });
    const more = await read();
    expect(more("plate")).toBe(more("cost_total") - 2100);
  });
  test("the quote list leaves the unit price empty with several rows, and gives it with one", async () => {
    load("partsMany");
    const many = await save();
    load("parts");
    const one = await save();
    const cells = buildQuoteListCsv([many, one], () => true).trim().split("\r\n").slice(1).map((x) => x.split(","));
    expect(cells[0]!.slice(6, 8)).toEqual(["54", ""]);
    expect(cells[1]!.slice(6, 8)).toEqual(["12", (sold(loose(SKU)).price / 100).toFixed(2)]);
  });
});

test("Spanish wording of the table and the window", async () => {
  setLocale("es");
  load("products");
  const el = await show(QuoteItems);
  expect(txt(el)).toContain("Nuevo producto");
  expect(txt(el.querySelector(`[data-item="${loose(SIDE)}"] .small`))).toMatch(/^parte suelta · 12 por cama/);
  await press(el.querySelector("[data-testid=product-add]")); await settle();
  expect(txt(document.querySelector("[role=dialog]"))).toContain("Usar toda la cama");
});
