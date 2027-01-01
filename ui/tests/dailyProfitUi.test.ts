// The profit per day on the page: what each row and part makes, its own markup, the daily profit and the hours of one quote, and
// what saving, slicing again and editing a product do with all that. The arithmetic is in dailyProfit.test.ts.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { nextTick, type App } from "vue";
import { clearToasts, toastList } from "@orca-plugins/ui-foundation/src/components/toast";
import OrderControls from "../src/components/price/OrderControls.vue";
import PricePanel from "../src/components/price/PricePanel.vue";
import QuoteItems from "../src/components/price/QuoteItems.vue";
import PricingDefaults from "../src/components/settings/PricingDefaults.vue";
import { m } from "../src/components/price/priceState";
import { countedPlates, HOST } from "../src/mock/fixtures";
import { createMockHost } from "../src/mock/host";
import { defaultDefaults, defaultSettings, mergeSettings, WORKDAY } from "../src/state/defaults";
import { isDirty } from "../src/state/dirty";
import { openQuote, saveQuote } from "../src/state/quotes";
import { parseQuotes } from "../src/state/validate";
import { breakProduct, derived, patchDraft, quoteItems, result, saveProduct, setFullPlate, setPlates, setRow, setRowMarkup, store } from "../src/state/store";
import type { SavedQuote, Settings } from "../src/state/types";
import { byPlates, en, load, mount, txt } from "./priceKit";
import { noWear } from "./saleKit";
import { exportText } from "../src/quoteFlow";

let app: App | null = null, root: HTMLElement | null = null;
const show = async (c: Parameters<typeof mount>[0]): Promise<HTMLElement> => { app?.unmount(); root?.remove(); const x = mount(c); app = x.app; root = x.root; await nextTick(); return x.root; };
beforeEach(() => { en(); clearToasts(); window.orca = createMockHost("ok"); });
/** The host stays while a drawing of the plates may still be asked of it: without its answer, the next save would wait for the timeout. */
afterEach(async () => { app?.unmount(); root?.remove(); app = null; root = null; await new Promise((r) => setTimeout(r, 250)); delete window.orca; document.body.innerHTML = ""; });

const TRAY = "72a400000001", HOOK = "400c00000001", SET = "prod:set";
const tray = `part:${TRAY}`, hook = `part:${HOOK}`;
/** Each plate costs R$ 40 whatever its size, so a tray costs R$ 20 and a hook R$ 2. No fees, no rounding. General markup 100%. */
const flat = (over: Partial<Settings["defaults"]> = {}) => (s: Settings): Settings => ({
  ...s, printers: { [HOST.printerModel!]: noWear() }, channels: [s.channels[0]!], comparedChannelIds: ["direct"], defaultChannelId: "direct",
  defaults: { ...s.defaults, energyPerKwh: "0", laborPerHourMinor: 4000, laborMinutes: 60, setupMinutes: 0, failureBp: 0, maintenancePerHourMinor: 0, fixedPerPrintHourMinor: 0, targetMarkupBp: 10000, pretty: "none", minOrderMinor: 0, dailyProfitMinor: 0, ...over },
});
const start = (over: Partial<Settings["defaults"]> = {}, plates: Parameters<typeof countedPlates>[0] = ["trays", "hooks"]): void => {
  load("daily", { settings: flat(over) });
  store.plates = countedPlates(plates);
  for (const p of store.plates) { p.slots = []; p.consumption = "zero"; }
};
const row = (id: string) => { const x = result.value; if (!x.ok) throw new Error("expected a quote"); return x.items!.find((i) => i.id === id)!; };
const price = (id: string): number => { const c = row(id).channels[0]!; if (!c.ok) throw new Error("no price"); return c.price; };
const at = (el: HTMLElement, id: string) => el.querySelector<HTMLElement>(`[data-daily="${id}"]`)!;
const fig = (el: HTMLElement, id: string, name: string) => txt(at(el, id).querySelector(`[data-cell=${name}] > :nth-child(2)`));
const markupOf = (el: HTMLElement, id: string) => at(el, id).querySelector<HTMLInputElement>(".mf input")!;
const type = async (input: HTMLInputElement, v: string) => { input.focus(); input.value = v; input.dispatchEvent(new Event("input", { bubbles: true })); await nextTick(); input.blur(); await nextTick(); };
const press = async (el: Element | null | undefined) => { if (!el) throw new Error("nothing to press"); (el as HTMLElement).click(); await nextTick(); };
const day = (el: HTMLElement, k: string) => el.querySelector<HTMLInputElement>(`[data-day=${k}] input`)!;
const set = () => saveProduct({ id: SET, name: "Set", quantity: 1, of: [{ key: TRAY, name: "Tray", units: 1 }, { key: HOOK, name: "Hook", units: 2 }] });
const save = async (): Promise<SavedQuote> => {
  const q = await saveQuote();
  if (!q) throw new Error("not saved");
  return parseQuotes(JSON.parse(JSON.stringify([q]))).quotes[0]!;
};

describe("the Quote panel", () => {
  test("each row says what it makes a day, how many come out and what an hour of the printer is sold for", async () => {
    start();
    const el = await show(QuoteItems);
    // 7 h / 1.5 h + 2 = 6.67 trays, 7 h / 0.5 h + 20 = 34 hooks
    expect([tray, hook].map((id) => [markupOf(el, id).value, fig(el, id, "perDay"), fig(el, id, "units"), fig(el, id, "hour")])).toEqual([
      ["100", m(13333), "6.67", m(2667)], ["100", m(6800), "34", m(800)],
    ]);
    expect(at(el, tray).getAttribute("aria-label")).toBe("Markup and profit per day, Tray");
    expect(derived.value.quoteInput.day).toBeUndefined(); // nothing of it sets a price: the quote is as before
    expect(el.querySelector("[data-cell=perDay] .fg-note")).toBeNull();
  });
  test("a typed markup changes only its row, and its arrow goes back to the one worked out, with Undo", async () => {
    start({ dailyProfitMinor: 30000 });
    const el = await show(QuoteItems), was = [price(tray), price(hook)];
    expect(was).toEqual([6500, 1083]); // 20 + 300/6.67, 2 + 300/34, up to the cent that reaches it
    expect([markupOf(el, tray).value, fig(el, tray, "perDay")]).toEqual(["225", m(30000)]);
    await type(markupOf(el, tray), "100");
    expect([price(tray), price(hook)]).toEqual([4000, was[1]]);
    expect(fig(el, tray, "perDay")).toBe(m(13333));
    expect(txt(at(el, tray).querySelector("[data-cell=perDay] .fg-note"))).toBe(`${m(30000)} expected`);
    await press(at(el, tray).querySelector(".mf .nf-head button"));
    expect([markupOf(el, tray).value, price(tray)]).toEqual(["225", 6500]);
    toastList.list[0]!.action!.run(); await nextTick();
    expect([markupOf(el, tray).value, price(tray)]).toEqual(["100", 4000]);
  });
  test("a product makes the average of its parts; each part has its own markup, and the product's goes to all", async () => {
    start({ dailyProfitMinor: 30000 }); set();
    const el = await show(QuoteItems);
    expect(fig(el, SET, "perDay")).toBe(m(30001)); // the cent it is rounded up to
    expect(txt(at(el, SET).querySelector("[data-cell=units] dt"))).toBe("Products per day");
    await press(el.querySelector("[data-testid=item-toggle]"));
    expect([TRAY, HOOK].map((k) => [markupOf(el, k).value, fig(el, k, "perDay")])).toEqual([["225", m(30000)], ["441.25", m(30005)]]); // two hooks ask for 17.65
    expect(txt(at(el, TRAY).querySelector("[data-cell=units] .fg-note"))).toBe("4.67 by day + 2 at night");
    const before = price(SET);
    await type(markupOf(el, TRAY), "100");
    expect(price(SET)).toBe(before - 2500);
    expect([markupOf(el, HOOK).value, fig(el, TRAY, "perDay"), fig(el, HOOK, "perDay")]).toEqual(["441.25", m(13333), m(30005)]);
    expect(derived.value.quoteInput.items![0]!.of.map((o) => o.markupBp)).toEqual([10000, undefined]);
    await type(markupOf(el, SET), "50");
    expect([markupOf(el, TRAY).value, markupOf(el, HOOK).value, price(SET)]).toEqual(["50", "50", 3600]);
    expect(derived.value.quoteInput.items![0]).toMatchObject({ markupBp: 5000, of: [{ key: TRAY, units: 1 }, { key: HOOK, units: 2 }] });
  });
  test("a plate quoted half empty: what a full one takes is typed, and the count of the plate takes it back", async () => {
    start();
    const el = await show(QuoteItems);
    await press(el.querySelector(`[data-item="${tray}"] [data-testid=item-toggle]`));
    const full = el.querySelector<HTMLInputElement>(`[data-part="${TRAY}"] .stepper-input`)!;
    expect(full.value).toBe("2");
    await type(full, "6");
    expect(derived.value.quoteInput.plates[0]!.parts![0]!.full).toBe(6);
    expect(fig(el, tray, "units")).toBe("10.7"); // 4.67 + 6: the 9 h it takes fit in the night
    expect(price(tray)).toBe(4000);
    await type(full, "2");
    expect(store.draft.full).toBeUndefined();
    expect("full" in derived.value.quoteInput.plates[0]!.parts![0]!).toBe(false);
  });
  test("a markup worked out over what can be typed is shown, and leaving it as it is is no error", async () => {
    start({ dailyProfitMinor: 300000 });
    const el = await show(QuoteItems), input = markupOf(el, tray);
    expect(input.value).toBe("2,250");
    input.focus(); input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await nextTick(); input.blur(); await nextTick();
    expect(at(el, tray).querySelector("[role=alert]")).toBeNull();
    expect(price(tray)).toBe(47000);
  });
  test("a plate of unknown time says so, and takes the general markup", async () => {
    start({ dailyProfitMinor: 30000 });
    store.plates = store.plates.map((p, k) => (k === 0 ? { ...p, seconds: 0, secondsKnown: false } : p));
    const el = await show(QuoteItems);
    expect(["perDay", "units", "hour"].map((c) => fig(el, tray, c))).toEqual(["—", "—", "—"]);
    expect(markupOf(el, tray).value).toBe("100");
  });
});

describe("the Price panel", () => {
  test("the hours are changed for one quote, and Settings keeps its own", async () => {
    start({ dailyProfitMinor: 30000 });
    const el = await show(OrderControls), before = price(tray);
    expect([day(el, "goal").value, day(el, "attended").value, day(el, "unattended").value]).toEqual(["300.00", "7", "13"]);
    await type(day(el, "attended"), "10");
    await type(day(el, "unattended"), "10");
    expect(store.draft.overrides.workday).toEqual({ attended: 1000, unattended: 1000 });
    expect(store.settings.defaults.workday).toEqual(WORKDAY);
    expect(price(tray)).toBe(2000 + 3462); // 10 / 1.5 + 2 = 8.67 a day
    expect(price(tray)).toBeLessThan(before);
    await type(day(el, "attended"), "15"); // 15 + 10 is more than a day
    expect(el.querySelector("[data-day=attended] [role=alert]")).not.toBeNull();
    expect(derived.value.defaults.workday.attended).toBe(1000);
  });
  test("one of the two sets the prices; what was typed for the day comes back", async () => {
    start({ dailyProfitMinor: 30000 });
    const el = await show(OrderControls), mode = () => [...el.querySelectorAll<HTMLElement>("[data-testid=price-mode] button, [data-testid=price-mode] [role=radio]")];
    expect(el.querySelector("#price-margin")).toBeNull();
    await type(day(el, "goal"), "150");
    await press(mode()[1]);
    expect(el.querySelector("#price-margin")).not.toBeNull();
    expect(day(el, "goal")).toBeNull();
    expect(price(tray)).toBe(4000);
    await press(mode()[0]);
    expect(derived.value.defaults.dailyProfitMinor).toBe(30000); // the usual one, from Settings
    start();
    const el2 = await show(OrderControls), again = () => [...el2.querySelectorAll<HTMLElement>("[data-testid=price-mode] button, [data-testid=price-mode] [role=radio]")];
    await press(again()[0]);
    expect(txt(el2.querySelector("[data-testid=day-note]"))).toBe("Enter an amount. Until then, the markup sets the prices.");
    expect(price(tray)).toBe(4000);
    await type(day(el2, "goal"), "150");
    await press(again()[1]); await press(again()[0]);
    expect(day(el2, "goal").value).toBe("150.00");
  });
  test("the order's profit is also said per day, and a quote by whole plates has none of this", async () => {
    start();
    // 2 trays make 40 in 0.3 days, and 20 hooks 40 in 0.588
    expect(txt(await show(PricePanel))).toContain(`${m(9007)}/day`);
    load("ok", { draft: byPlates() });
    const el = await show(PricePanel);
    expect(el.querySelector("[data-testid=price-mode]")).toBeNull();
    expect(txt(el)).not.toContain("/day");
  });
  test("a discount that leaves a row under the day's profit is told", async () => {
    start({ dailyProfitMinor: 30000, discountTiers: [{ minQty: 2, discountBp: 1000 }] });
    const c = derived.value.selected;
    expect(c?.ok && c.flags.belowTarget).toBe(true);
    expect(txt((await show(PricePanel)).querySelector("[data-flag=belowTarget]"))).toBe(`Note: Tray earns ${m(25667)} a day, under the ${m(30000)} you expect, after discount or minimum.`);
  });
});

describe("what is typed stays", () => {
  test("saving and opening a quote brings back its markups, hours and full plates, with nothing to save", async () => {
    start({ dailyProfitMinor: 30000 }); set();
    setRowMarkup(SET, 10000, TRAY); setFullPlate(HOOK, 30);
    patchDraft({ overrides: { ...store.draft.overrides, workday: { attended: 1000, unattended: 1000 } } });
    const q = await save(), was = price(SET);
    expect(isDirty()).toBe(false);
    expect(q.input.day).toEqual({ attendedS: 36000, unattendedS: 36000, goalMinor: 30000 });
    store.quotes = [q];
    store.settings = { ...store.settings, defaults: { ...store.settings.defaults, dailyProfitMinor: 0, workday: { attended: 100, unattended: 100 } } };
    openQuote(q.id);
    expect(isDirty()).toBe(false);
    expect(price(SET)).toBe(was);
    expect(derived.value.defaults).toMatchObject({ dailyProfitMinor: 30000, workday: { attended: 1000, unattended: 1000 } });
    expect(store.draft.full).toEqual({ [HOOK]: 30 });
    setRowMarkup(SET, null, TRAY);
    expect(isDirty()).toBe(true);
    setRowMarkup(SET, 10000, TRAY);
    expect(isDirty()).toBe(false);
  });
  test("a quote saved without a day shows today's hours and is not edited by them", async () => {
    start();
    const q = await save();
    expect("day" in q.input).toBe(false);
    store.quotes = [q];
    store.settings = { ...store.settings, defaults: { ...store.settings.defaults, dailyProfitMinor: 50000, workday: { attended: 1000, unattended: 1000 } } };
    openQuote(q.id);
    expect(derived.value.defaults).toMatchObject({ dailyProfitMinor: 0, workday: { attended: 1000, unattended: 1000 } });
    expect([isDirty(), price(tray)]).toEqual([false, 4000]);
  });
  test("a new slice, breaking a product up and editing it keep the typed markups", () => {
    start({ dailyProfitMinor: 30000 });
    setRowMarkup(tray, 10000); setFullPlate(TRAY, 4);
    const next = countedPlates(["trays", "hooks"]);
    next[0]!.parts = [{ ...next[0]!.parts![0]!, key: "feedfeedfeed", pieces: 3, volumeMm3: 50000 }]; // resized, and one more on the plate
    setPlates(next);
    expect(quoteItems.value.rows[0]).toMatchObject({ id: "part:feedfeedfeed", quantity: 3, markupBp: 10000 }); // the quantity still follows the plate
    expect(store.draft.full).toEqual({ feedfeedfeed: 4 });
    start({ dailyProfitMinor: 30000 });
    setRowMarkup(tray, 10000); set();
    expect(derived.value.quoteInput.items![0]!.of.map((o) => o.markupBp)).toEqual([10000, undefined]); // joined with its own
    saveProduct({ id: SET, name: "Set of two", quantity: 5, of: [{ key: TRAY, name: "Tray", units: 2 }, { key: HOOK, name: "Hook", units: 2 }] });
    expect(quoteItems.value.rows[0]).toMatchObject({ name: "Set of two", quantity: 5, parts: [{ units: 2, markupBp: 10000 }, { units: 2 }] });
    breakProduct(SET);
    expect(quoteItems.value.rows.map((r) => [r.id, r.markupBp])).toEqual([[tray, 10000], [hook, undefined]]);
  });
  test("the customer's file says nothing of it", async () => {
    start({ dailyProfitMinor: 30000 });
    setRow(tray, { quantity: 3 });
    const q = await save();
    const text = new DOMParser().parseFromString(exportText(q, "html")!.text, "text/html").body.textContent!;
    expect(text).toContain("Tray");
    expect(text).not.toMatch(/markup|per day|\/day|machine/i);
  });
});

describe("Settings › Pricing", () => {
  test("the daily profit and the hours are kept as the usual ones; an empty field is none", async () => {
    start();
    const el = await show(PricingDefaults);
    expect(day(el, "goal").value).toBe("");
    await type(day(el, "goal"), "300");
    await type(day(el, "attended"), "8");
    expect(store.settings.defaults).toMatchObject({ dailyProfitMinor: 30000, workday: { attended: 800, unattended: 1300 } });
    expect(price(tray)).toBeLessThan(6500);
    await type(day(el, "goal"), "");
    expect(store.settings.defaults.dailyProfitMinor).toBe(0);
    expect(price(tray)).toBe(4000);
  });
  test("an older file gets no daily profit and the usual hours; hours past a day are not taken", () => {
    const base = defaultSettings(null, "Direct"), { dailyProfitMinor: _a, workday: _b, ...older } = defaultDefaults();
    expect(mergeSettings({ ...base, defaults: older }, base).defaults).toMatchObject({ dailyProfitMinor: 0, workday: WORKDAY });
    expect(mergeSettings({ ...base, defaults: { ...older, workday: { attended: 1300, unattended: 1300 } } }, base).defaults.workday).toEqual(WORKDAY);
  });
});
