// The customer's tax (IVA, VAT, GST…): the engine's amounts, the sheet, the designs, the CSV, and a quote that keeps its own.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";
import { call } from "../src/bridge";
import SheetSettings from "../src/components/settings/SheetSettings.vue";
import PricingDefaults from "../src/components/settings/PricingDefaults.vue";
import CostDefaults from "../src/components/settings/CostDefaults.vue";
import QuotePreview from "../src/components/quotes/QuotePreview.vue";
import PricePanel from "../src/components/price/PricePanel.vue";
import PriceBar from "../src/components/price/PriceBar.vue";
import SectionsArea from "../src/views/SectionsArea.vue";
import { computeQuote, type ChannelOk, type QuoteInput, type QuoteTax } from "../src/engine/quote";
import { taxOn } from "../src/engine/quotePricing";
import { LOCALES, setLocale, t } from "../src/i18n";
import { exportText, isDirty, previewDraft, sheetFor } from "../src/quoteFlow";
import { sampleSheetModel, sheetHtml } from "../src/quoteExport";
import { buildFlags } from "../src/components/price/flagList";
import { hasOverride, saveSectionDefaults } from "../src/components/costs/shared";
import { addDesign } from "../src/state/designs";
import { defaultDefaults, migrateDefaults, resetNames } from "../src/state/defaults";
import { defaultsDiff, defaultsFromInput } from "../src/state/derive";
import { duplicateQuote, openQuote, saveQuote, useCurrentSettings, useCurrentSlice } from "../src/state/quotes";
import { closePreview, derived, patchDefaults, patchDraft, quoteItems, setOverride, setRow, store } from "../src/state/store";
import { NO_TAX } from "../src/state/tax";
import { BUILTIN, forgetFiles } from "../src/state/templates";
import type { SavedQuote } from "../src/state/types";
import { parseQuotes } from "../src/state/validate";
import { drawFile, missingTax } from "../src/template/view";
import { mount, txt } from "./priceKit";
import { sale } from "./saleKit";

vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: vi.fn() }));

const IVA: QuoteTax = { name: "IVA", bp: 2100, included: false, shipping: true };
const mounts: ReturnType<typeof mount>[] = [];
const view = (c: Parameters<typeof mount>[0], props = {}): HTMLElement => { const m = mount(c, props); mounts.push(m); return m.root; };
const sel = (): ChannelOk => { const s = derived.value.selected; if (!s?.ok) throw new Error("expected a price"); return s; };
const byLabel = (el: Element, label: string): HTMLInputElement => {
  const l = [...el.querySelectorAll("label")].find((x) => txt(x) === label);
  if (!l) throw new Error(`no field "${label}"`);
  return el.querySelector<HTMLInputElement>(`#${CSS.escape(l.htmlFor)}`)!;
};
async function type(input: HTMLInputElement, value: string): Promise<void> { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); await nextTick(); }
/** $4.00 a piece (saleKit): 2,500 pieces are the 10,000.00 of the examples. */
const ordered = (quantity: number): void => setRow(quoteItems.value.rows[0]!.id, { quantity });
const tenThousand = (): void => ordered(2500);
const shipping = (minor: number): void => setOverride("shipping", { mode: "customer", minor });

beforeEach(() => {
  sale();
  forgetFiles();
  store.settings.ui.sheetMode = "summary";
  vi.mocked(call).mockImplementation((async (cmd: string, a: { quotes: SavedQuote[] }) => (cmd === "save_quotes" ? { quotes: JSON.parse(JSON.stringify(a.quotes)) as SavedQuote[] } : cmd === "export_file" ? { path: "out" } : {})) as never);
});
afterEach(() => {
  mounts.splice(0).forEach(({ app, root }) => { app.unmount(); root.remove(); });
  closePreview();
  setLocale("en");
});

describe("the amounts", () => {
  test("added at the end: 10,000 + 21% = 12,100", () => {
    tenThousand();
    patchDefaults({ tax: IVA });
    expect(sel()).toMatchObject({ orderTotal: 1_000_000, salesTax: 210_000, grandTotal: 1_210_000 });
  });
  test.each([[true, 231_000, 1_331_000], [false, 210_000, 1_310_000]])("1,000 of shipping, taxed: %s", (taxed, tax, total) => {
    tenThousand();
    shipping(100_000);
    patchDefaults({ tax: { ...IVA, shipping: taxed } });
    expect(sel()).toMatchObject({ orderTotal: 1_000_000, shippingCharged: 100_000, salesTax: tax, grandTotal: total });
  });
  test("included: 20,000 holds 3,471.07 of tax and stays 20,000", () => {
    ordered(5000);
    patchDefaults({ tax: { ...IVA, included: true } });
    expect(sel()).toMatchObject({ orderTotal: 2_000_000, salesTax: 347_107, grandTotal: 2_000_000 });
  });
  test("included with shipping: only what is taxed counts", () => {
    tenThousand();
    shipping(100_000);
    patchDefaults({ tax: { ...IVA, included: true } });
    expect(sel()).toMatchObject({ salesTax: taxOn(1_100_000, { bp: 2100, included: true }), grandTotal: 1_100_000 });
    patchDefaults({ tax: { ...IVA, included: true, shipping: false } });
    expect(sel()).toMatchObject({ salesTax: taxOn(1_000_000, { bp: 2100, included: true }), grandTotal: 1_100_000 });
  });
  test.each([false, true])("price, cost, fees, profit and margin do not move (included: %s)", (included) => {
    ordered(7);
    patchDraft({ discountTiers: [{ minQty: 5, discountBp: 500 }] });
    shipping(990);
    const { salesTax: _s, grandTotal: _g, ...before } = sel();
    patchDefaults({ tax: { ...IVA, included } });
    const { salesTax, grandTotal: _g2, ...after } = sel();
    expect(salesTax).toBeGreaterThan(0);
    expect(after).toEqual(before);
  });
  test("a half cent rounds up, and a currency without cents has none", () => {
    expect([taxOn(50, { bp: 100, included: false }), taxOn(49, { bp: 100, included: false }), taxOn(1234, { bp: 1050, included: false })]).toEqual([1, 0, 130]);
    expect(taxOn(100, { bp: 10000, included: true })).toBe(50);
  });
  test("every quantity row carries its own tax", () => {
    patchDefaults({ tax: IVA });
    patchDraft({ byPlates: true, quantity: 10, discountTiers: [{ minQty: 5, discountBp: 1000 }] }); // a quote from before products: one quantity to compare
    const r = derived.value.result;
    if (!r.ok) throw new Error("no result");
    expect(r.batchTable).toHaveLength(2);
    for (const row of r.batchTable) for (const c of row.channels) if (c.ok) expect(c.grandTotal).toBe(c.orderTotal + taxOn(c.orderTotal, IVA));
  });
  test("the engine refuses a tax it cannot read", () => {
    const input = derived.value.quoteInput;
    for (const tax of [{ ...IVA, bp: 0 }, { ...IVA, bp: 10001 }, { ...IVA, bp: 21.5 }, { ...IVA, name: 3 }, { ...IVA, included: "no" }, { bp: 2100 }, null, []]) {
      const r = computeQuote({ ...input, tax } as unknown as QuoteInput);
      expect(r.ok, JSON.stringify(tax)).toBe(false);
    }
  });
});

describe("the setting", () => {
  test("starts with none, and none leaves no trace in the quote", () => {
    expect(defaultDefaults().tax).toEqual(NO_TAX);
    expect(derived.value.quoteInput).not.toHaveProperty("tax");
    patchDefaults({ tax: { ...IVA, bp: 0 } });
    expect(derived.value.quoteInput).not.toHaveProperty("tax");
    expect(sel().salesTax).toBe(0);
  });
  test("an older file gets it, a damaged one says so", () => {
    const { tax: _tax, ...older } = defaultDefaults();
    expect(migrateDefaults(older, defaultDefaults())).toMatchObject({ value: { tax: NO_TAX }, reset: [] });
    expect(migrateDefaults({ ...older, tax: IVA }, defaultDefaults()).value.tax).toEqual(IVA);
    for (const tax of [null, "IVA", { ...IVA, bp: 10001 }, { ...IVA, bp: -1 }, { ...IVA, name: "x".repeat(31) }, { name: "IVA", bp: 2100 }]) expect(resetNames({ defaults: { tax } }), JSON.stringify(tax)).toEqual(["tax"]);
  });
  test.each(LOCALES)("%s: an empty name shows the taxes of several countries, IVA among them, and the help says what is printed", (lang) => {
    setLocale(lang);
    const el = view(PricingDefaults), name = byLabel(el, t("field.taxName"));
    expect(name.placeholder.split(/[,、] ?/).length).toBeGreaterThanOrEqual(3);
    expect(name.placeholder).toContain("IVA");
    expect(document.getElementById(name.getAttribute("aria-describedby")!)!.textContent).toBe(t("field.taxNameHelp", { tax: t("field.tax") }));
  });
  test("Settings › Pricing: name, rate and the two choices, with what it means for the costs", async () => {
    const el = view(PricingDefaults);
    expect(el.querySelector("[data-tax-costs]")).toBeNull();
    expect([...el.querySelectorAll("label")].map(txt)).not.toContain(t("field.taxIncluded"));
    await type(byLabel(el, t("field.taxName")), "IVA");
    await type(byLabel(el, t("field.taxRate")), "10.5");
    expect(store.settings.defaults.tax).toEqual({ ...IVA, bp: 1050 });
    expect(txt(el.querySelector("[data-tax-costs]"))).toContain("Enter costs without IVA");
    byLabel(el, t("field.taxIncluded")).click();
    await nextTick();
    expect(store.settings.defaults.tax.included).toBe(true);
    expect(txt(el.querySelector("[data-tax-costs]"))).toContain("Enter costs with IVA");
    byLabel(el, t("field.taxShipping")).click();
    await nextTick();
    expect(store.settings.defaults.tax.shipping).toBe(false);
  });
  test("Settings › Costs says it too, only with a tax", async () => {
    const el = view(CostDefaults);
    expect(el.querySelector("[data-tax-costs]")).toBeNull();
    patchDefaults({ tax: IVA });
    await nextTick();
    expect(txt(el.querySelector("[data-tax-costs]"))).toContain("Enter costs without IVA");
  });
});

describe("the calculator", () => {
  test("the last row of Costs changes this quote alone, and Save as defaults the shop", async () => {
    patchDefaults({ tax: IVA });
    store.settings.ui.open.tax = true;
    const el = view(SectionsArea);
    const row = el.querySelector("[data-section=tax]")!;
    expect(txt(row.querySelector(".sec-sum"))).toBe("IVA 21% · added at the end");
    expect(txt(el.querySelector("[data-tax-costs]"))).toContain("Enter costs without IVA");
    await type(byLabel(row, t("field.taxRate")), "0");
    expect(txt(row.querySelector(".sec-sum"))).toBe(t("summary.noTax"));
    expect(el.querySelector("[data-tax-costs]")).toBeNull();
    expect(hasOverride(["tax"])).toBe(true);
    expect(store.settings.defaults.tax).toEqual(IVA);
    expect(sel().grandTotal).toBe(sel().orderTotal);
    saveSectionDefaults(["tax"]);
    expect(store.settings.defaults.tax.bp).toBe(0);
    expect(hasOverride(["tax"])).toBe(false);
  });
  test("one piece shows its total once a tax is added, not when it is included", async () => {
    const el = view(PricePanel), bar = view(PriceBar, { hidden: false });
    expect(el.querySelector("[data-testid=order-line]")).toBeNull();
    patchDefaults({ tax: IVA });
    await nextTick();
    expect(txt(el.querySelector("[data-testid=hero-price]"))).toBe("$4.00");
    expect(txt(el.querySelector("[data-testid=order-line]"))).toBe("$4.84 order total for 1 piece incl. $0.84 IVA");
    expect(txt(el.querySelector(".actions .total"))).toContain("$4.84");
    expect(txt(bar.querySelector(".total"))).toContain("$4.84");
    patchDefaults({ tax: { ...IVA, included: true } });
    await nextTick();
    expect(el.querySelector("[data-testid=order-line]")).toBeNull();
    expect(bar.querySelector(".total")).toBeNull();
    ordered(2);
    shipping(200);
    await nextTick();
    expect(txt(el.querySelector("[data-testid=order-line]"))).toBe("$10.00 order total for 2 pieces incl. $2.00 shipping · incl. $1.74 IVA");
  });
  test("the same rate on the channel is pointed out: it would be charged twice", () => {
    const flags = () => buildFlags(derived.value, { m: String, pct: String }, {}).map((f) => f.id);
    store.settings.channels[0]!.taxBp = 2100;
    expect(flags()).not.toContain("taxTwice");
    patchDefaults({ tax: IVA });
    expect(flags()).toContain("taxTwice");
    patchDefaults({ tax: { ...IVA, bp: 1050 } });
    expect(flags()).not.toContain("taxTwice");
  });
});

describe("the sheet", () => {
  const saved = async (): Promise<SavedQuote> => { const q = await saveQuote(); if (!q) throw new Error("not saved"); return q; };
  const order = (text: string, ...parts: string[]): void => { let at = -1; for (const p of parts) { const i = text.indexOf(p, at + 1); expect(i, `${p} in ${text}`).toBeGreaterThan(at); at = i; } };

  test("added: subtotal, shipping, tax, total, in every design and in the file", async () => {
    tenThousand();
    shipping(100_000);
    patchDefaults({ tax: IVA });
    const q = await saved();
    expect(q.summary.grandTotal).toBe(1_331_000);
    const m = sheetFor(q)!;
    expect(m).toMatchObject({ tax: { label: "IVA 21%", value: "$2,310.00" }, taxNote: "", total: { value: "$13,310.00" } });
    for (const html of [sheetHtml(m), ...Object.values(BUILTIN).map((d) => drawFile(m, d))]) {
      const page = txt(new DOMParser().parseFromString(html, "text/html").body);
      order(page, "Subtotal", "$10,000.00", "Shipping", "$1,000.00", "IVA 21%", "$2,310.00", "Total", "$13,310.00");
      expect(page).not.toContain("included");
    }
  });
  test("shipping left out of the tax: the line says what the rate is on", async () => {
    shipping(500);
    patchDefaults({ tax: { ...IVA, shipping: false } });
    expect(sheetFor(await saved())!.tax!.label).toBe("IVA 21% (on the subtotal)");
    patchDraft({ overrides: {} }); // no shipping: nothing to tell apart
    expect(sheetFor(await saved())!.tax!.label).toBe("IVA 21%");
  });
  test("included: the total stays and a note under it says how much is tax", async () => {
    ordered(5000);
    patchDefaults({ tax: { ...IVA, included: true } });
    const m = sheetFor(await saved())!;
    expect(m).toMatchObject({ tax: null, taxNote: "IVA 21% included: $3,471.07", total: { value: "$20,000.00" } });
    for (const html of [sheetHtml(m), ...Object.values(BUILTIN).map((d) => drawFile(m, d))]) order(txt(new DOMParser().parseFromString(html, "text/html").body), "Total", "$20,000.00", "IVA 21% included: $3,471.07");
  });
  test("no name reads Tax in each language, and rates keep two decimals", async () => {
    patchDefaults({ tax: { ...IVA, name: "  ", bp: 825 } });
    const q = await saved();
    for (const l of LOCALES) { setLocale(l); expect(sheetFor(q)!.tax!.label.startsWith(t("field.tax")), l).toBe(true); }
    setLocale("en");
    expect(sheetFor(q)!.tax!.label).toBe("Tax 8.25%");
  });
  test("a name is text, never markup", async () => {
    patchDefaults({ tax: { ...IVA, name: "<img src=x onerror=1>" } });
    const html = sheetHtml(sheetFor(await saved())!);
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
  });
  test("the sample in Settings follows the setting", async () => {
    const el = view(SheetSettings);
    const paper = (): string => txt(el.querySelector(".se-preview .quote-sheet"));
    expect(paper()).not.toContain("IVA");
    patchDefaults({ tax: IVA });
    await nextTick();
    order(paper(), "Subtotal", "$90.00", "IVA 21%", "$18.90", "Total", "$108.90");
    patchDefaults({ tax: { ...IVA, included: true } });
    await nextTick();
    order(paper(), "Total", "$90.00", "IVA 21% included: $15.62");
  });
  test("a design of the shop's own that hides the tax is pointed out when added, in the gallery and in the preview", async () => {
    const bare = "<p>{{labels.total}} {{total}}</p>";
    const m = sampleSheetModel(store.settings.sheet, "USD", IVA), noted = sampleSheetModel(store.settings.sheet, "USD", { ...IVA, included: true });
    expect(missingTax(m, null)).toBe("");
    expect(missingTax(sampleSheetModel(store.settings.sheet, "USD"), bare)).toBe("");
    expect(missingTax(m, bare)).toBe("{{taxName}} {{tax}}");
    expect(missingTax(m, `<!-- {{tax}} -->${bare}{{taxId}}`)).toBe("{{taxName}} {{tax}}");
    expect(missingTax(m, `${bare}{{#tax}}{{ tax }}{{/tax}}`)).toBe("");
    expect(missingTax(noted, `${bare}{{tax}}`)).toBe("{{taxNote}}");
    for (const d of Object.values(BUILTIN)) expect([missingTax(m, d), missingTax(noted, d)]).toEqual(["", ""]);

    patchDefaults({ tax: IVA });
    expect(await addDesign(new File([bare], "mine.html", { type: "text/html" }))).not.toBeNull();
    const text = t("design.noTax", { tags: "{{taxName}} {{tax}}" });
    expect(txt(view(SheetSettings).querySelector("[data-no-tax]"))).toBe(text);
    await previewDraft();
    expect(txt(view(QuotePreview).querySelector("[data-no-tax]"))).toBe(text);
  });
});

describe("a saved quote keeps its own", () => {
  test("one saved without a tax does not change, nor look edited, when the shop starts charging it", async () => {
    const q = (await saveQuote())!;
    expect(q.input).not.toHaveProperty("tax");
    patchDefaults({ tax: IVA });
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(hasOverride(["tax"])).toBe(false);
    expect(sel().grandTotal).toBe(q.summary.grandTotal);
    expect(sheetFor(q)).toMatchObject({ tax: null, taxNote: "", total: { value: "$4.00" } });
    useCurrentSlice(); // today's plates, still this quote's terms
    expect(sel().salesTax).toBe(0);
  });
  test("reopened with its tax; changed for it alone; today's settings only on request", async () => {
    patchDefaults({ tax: IVA });
    const q = (await saveQuote())!;
    patchDefaults({ tax: { ...IVA, name: "GST", bp: 1000 } });
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(derived.value.defaults.tax).toEqual(IVA);
    setOverride("tax", { ...IVA, bp: 0 }); // an exempt customer
    expect(isDirty()).toBe(true);
    const exempt = (await saveQuote())!;
    expect(exempt.id).toBe(q.id);
    expect(exempt.input).not.toHaveProperty("tax");
    expect(exempt.summary.grandTotal).toBe(400);
    openQuote(q.id);
    useCurrentSettings();
    expect(sel()).toMatchObject({ salesTax: 40, grandTotal: 440 });
  });
  test("a copy carries it", async () => {
    patchDefaults({ tax: IVA });
    const q = (await saveQuote())!;
    patchDefaults({ tax: { ...NO_TAX } });
    await duplicateQuote(q.id);
    expect(store.quotes).toHaveLength(2);
    expect(store.quotes[1]!.input.tax).toEqual(IVA);
  });
  test("read back exactly, and two ways of charging none are no difference", () => {
    patchDefaults({ tax: IVA });
    expect(defaultsFromInput(derived.value.quoteInput, 2).tax).toEqual(IVA);
    const d = defaultDefaults();
    expect(defaultsDiff({ ...d, tax: { ...NO_TAX } }, { ...d, tax: { ...IVA, bp: 0 } })).toEqual({});
    expect(defaultsDiff({ ...d, tax: { ...NO_TAX } }, { ...d, tax: IVA })).toEqual({ tax: NO_TAX });
  });
  test("a damaged tax sets the row aside instead of printing a wrong total", async () => {
    patchDefaults({ tax: IVA });
    const q = JSON.parse(JSON.stringify(await saveQuote())) as SavedQuote;
    expect(parseQuotes([q]).quotes).toHaveLength(1);
    for (const tax of [{ ...IVA, bp: "21" }, { ...IVA, bp: 99999 }, { name: "IVA", bp: 2100 }, 21]) expect(parseQuotes([{ ...q, input: { ...q.input, tax } }]).bad, JSON.stringify(tax)).toHaveLength(1);
  });
});

describe("the CSV", () => {
  const rows = async (): Promise<string[]> => exportText((await saveQuote())!, "csv")!.text.split("\r\n");
  test("a row of its own before the total, apart from the channel's tax", async () => {
    store.settings.channels[0]!.taxBp = 600;
    patchDefaults({ tax: IVA });
    const all = await rows(), kinds = all.map((r) => r.split(",")[7]);
    expect(kinds.indexOf("sales_tax")).toBe(kinds.indexOf("total") - 1);
    const total = sel();
    expect(all.find((r) => r.includes(",sales_tax,"))).toMatch(new RegExp(`,sales_tax,IVA 21%,,${(total.salesTax / 100).toFixed(2)}$`));
    expect(all.find((r) => r.includes(",total,"))).toMatch(new RegExp(`,${(total.grandTotal / 100).toFixed(2)}$`));
    expect(kinds).toContain("tax");
  });
  test("included has its own kind; no tax, no row", async () => {
    expect((await rows()).join("\n")).not.toContain("sales_tax");
    setOverride("tax", { ...IVA, included: true });
    expect((await rows()).filter((r) => r.includes("sales_tax"))).toEqual([expect.stringMatching(/,sales_tax_included,IVA 21%,,0\.69$/)]);
  });
});
