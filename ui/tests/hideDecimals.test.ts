// "Hide decimals", in the head of the Price panel: what it changes on the calculator page and everything it leaves alone.
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { nextTick, type App } from "vue";
import { clearToasts } from "@orca-plugins/ui-foundation/src/components/toast";
import PricePanel from "../src/components/price/PricePanel.vue";
import QuoteItems from "../src/components/price/QuoteItems.vue";
import { m } from "../src/components/price/priceState";
import { createMockHost } from "../src/mock/host";
import { exportText } from "../src/quoteFlow";
import { amount, exactAmount, hideDecimals } from "../src/state/amounts";
import { defaultSettings, mergeSettings, resetNames } from "../src/state/defaults";
import { isDirty } from "../src/state/dirty";
import { saveQuote } from "../src/state/quotes";
import { result, store } from "../src/state/store";
import { en, load, mount, txt } from "./priceKit";

let open: { app: App; root: HTMLElement }[] = [];
const show = async (c: Parameters<typeof mount>[0]): Promise<HTMLElement> => { const x = mount(c); open.push(x); await nextTick(); return x.root; };
const box = (el: HTMLElement) => el.querySelector<HTMLInputElement>("#hide-decimals");
const tick = async (el: HTMLElement) => { box(el)!.click(); await nextTick(); };
beforeEach(() => { en(); clearToasts(); window.orca = createMockHost("ok"); });
afterEach(async () => { for (const x of open) { x.app.unmount(); x.root.remove(); } open = []; await new Promise((r) => setTimeout(r, 250)); delete window.orca; document.body.innerHTML = ""; });

describe("hide decimals", () => {
  test("the amounts of the page lose them, and come back; the price is the same", async () => {
    load("daily");
    const panel = await show(PricePanel), quote = await show(QuoteItems);
    const figures = () => [...quote.querySelectorAll("[data-cell=price] dd, [data-cell=total] dd, [data-item-total] dd")].map(txt), hero = () => txt(panel.querySelector("[data-testid=hero-price]"));
    const before = [hero(), ...figures()], worked = JSON.stringify(result.value);
    expect(before.some((x) => /\.\d\d$/.test(x))).toBe(true);
    await tick(panel);
    expect(box(panel)!.checked).toBe(true);
    for (const x of [hero(), ...figures()]) expect(x).not.toMatch(/\.\d\d$/);
    expect(JSON.stringify(result.value)).toBe(worked);
    await tick(panel);
    expect([hero(), ...figures()]).toEqual(before);
  });
  test("what is typed keeps them, and so does what has to be exact", async () => {
    load("daily"); hideDecimals(true);
    const panel = await show(PricePanel);
    expect(panel.querySelector<HTMLInputElement>("[data-day=goal] input")!.value).toMatch(/\.\d\d$/);
    expect(txt(panel)).toContain("Hide decimals");
    expect([amount(7990), m(7990), exactAmount(7990), amount(45)].map((x) => x.replace(/^\D+/, ""))).toEqual(["80", "80", "79.90", "0.45"]);
  });
  test("the customer's sheet and the CSV are the same with it or without it; it is no change to the quote", async () => {
    load("daily");
    const q = (await saveQuote())!, files = () => [exportText(q, "html")!.text, exportText(q, "csv")!.text];
    const before = files();
    hideDecimals(true); await nextTick();
    expect(isDirty()).toBe(false);
    expect(files()).toEqual(before);
  });
  test("it is kept in the settings; a damaged value is off", () => {
    load("daily"); hideDecimals(true);
    const base = defaultSettings(null, "Direct"), saved = JSON.parse(JSON.stringify(store.settings));
    expect(mergeSettings(saved, base).ui.wholeAmounts).toBe(true);
    expect(mergeSettings({ ui: { wholeAmounts: "yes" } }, base).ui.wholeAmounts).toBeUndefined();
    expect(resetNames({ ui: { wholeAmounts: "yes" } })).toEqual(["ui.wholeAmounts"]);
  });
  test("a currency with no decimals has no checkbox", async () => {
    load("daily");
    store.spoolman.data = { ...store.spoolman.data, currency: "JPY" }; await nextTick();
    expect(box(await show(PricePanel))).toBeNull();
  });
});
