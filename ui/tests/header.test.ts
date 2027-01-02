import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";
import { BAMBU_HOST, HOST } from "../src/mock/fixtures";

const call = vi.fn();
vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: (...a: unknown[]) => call(...a) }));

import AppHeader from "../src/components/AppHeader.vue";
import PrinterChip from "../src/components/PrinterChip.vue";
import PricePanel from "../src/components/price/PricePanel.vue";
import { t } from "../src/i18n";
import { derived, setLanguage, store } from "../src/state/store";
import { click, field, mount, seed, type, unmount } from "./costsHarness";

beforeEach(() => { vi.useFakeTimers(); call.mockReset(); });
afterEach(() => { unmount(); vi.clearAllTimers(); vi.useRealTimers(); });

describe("PrinterChip", () => {
  const chip = (): HTMLElement => mount(PrinterChip, { printer: derived.value.printer });
  test("estimated match shows the Estimated badge; saved value does not", () => {
    seed({ host: BAMBU_HOST, settings: { printers: {} } });
    const est = chip();
    expect(est.textContent).toContain("Bambu Lab X1 Carbon");
    expect(est.textContent).toContain("120 W");
    expect(est.textContent).toContain(t("printer.estimatedPower"));
    seed();
    const saved = chip();
    expect(saved.textContent).not.toContain(t("printer.estimatedPower"));
  });
  test("no model reads No printer and has no popover", () => {
    seed({ host: { ...HOST, printerModel: null, printerPreset: null } });
    const r = chip();
    expect(r.textContent).toContain(t("header.noPrinter"));
    expect(r.querySelector("button")).toBeNull();
  });
  test("a printer that is not in the list offers to add it, and is edited once it is", async () => {
    seed({ settings: { printers: {} } });
    const r = chip();
    await click(r.querySelector("button.chip"));
    const dlg = document.querySelector("[role=dialog]") as HTMLElement;
    expect(dlg.textContent).toContain("Snapmaker U1 is not in your printers");
    expect(dlg.querySelector("input")).toBeNull();
    await click(dlg.querySelector("[data-testid=chip-add-printer]"));
    expect(store.settings.printers).toEqual({ "Snapmaker U1": { watts: null, acquisitionMinor: null, lifetimeHours: null } });
  });
  test("editing watts in the popover saves to settings.printers; Use suggested clears it", async () => {
    seed({ settings: { printers: { "Snapmaker U1": { watts: null, acquisitionMinor: null, lifetimeHours: null } } } });
    const r = chip();
    await click(r.querySelector("button.chip"));
    const dlg = document.querySelector("[role=dialog]") as HTMLElement;
    expect(dlg.textContent).toContain("Suggested:");
    await type(field(dlg, t("field.watts")), "165");
    expect(store.settings.printers["Snapmaker U1"]?.watts).toBe(165);
    expect(store.settings.printers["Snapmaker U1"]).not.toHaveProperty("hotWatts");
    await type(field(dlg, t("field.hotWatts")), "240");
    expect(store.settings.printers["Snapmaker U1"]).toMatchObject({ watts: 165, hotWatts: 240 });
    expect(store.settings.printers["Snapmaker U1"]?.acquisitionMinor).toBeNull();
  });
  test("Use suggested appears only for a saved value and resets it", async () => {
    seed();
    const r = chip();
    await click(r.querySelector("button.chip"));
    const use = [...document.querySelectorAll("[role=dialog] button")].find((b) => b.textContent === t("printer.useSuggested"))!;
    await click(use);
    expect(store.settings.printers["Snapmaker U1"]?.watts).toBeNull();
    expect(store.settings.printers["Snapmaker U1"]?.acquisitionMinor).toBe(450000);
  });
});

describe("AppHeader", () => {
  test("shows project name and printer chip; the currency sits on the price panel; the language select lives in Settings, not here", async () => {
    seed();
    const r = mount(AppHeader, { view: "calc" });
    expect(r.textContent).toContain("Desk organizer");
    expect(r.textContent).toContain("Snapmaker U1");
    expect(r.querySelector("select")).toBeNull();
    setLanguage("pt-BR"); // the Settings select calls this
    await nextTick();
    expect(store.settings.language).toBe("pt-BR");
    expect(r.querySelector("[role=tablist] [role=tab] span")!.textContent).toBe("Calculadora");
    setLanguage("en");
    expect(mount(PricePanel).querySelector(".cur")!.textContent).toBe("BRL");
  });
  test("every tab keeps its name; the current one is marked selected (narrow bars put the tabs on their own scrolling line)", () => {
    seed();
    const r = mount(AppHeader, { view: "quotes" });
    expect(r.querySelector("[role=tablist]")).not.toBeNull();
    const labels = [...r.querySelectorAll<HTMLElement>("[role=tab]")].map((b) => ({ on: b.getAttribute("aria-selected") === "true", name: b.querySelector("span")!.textContent }));
    expect(labels).toEqual([{ on: false, name: "Calculator" }, { on: true, name: "Quotes" }, { on: false, name: "Extras and stock" }, { on: false, name: "Settings" }]);
  });
  test("untitled project fallback and currency chip source title", () => {
    seed({ host: { ...BAMBU_HOST, projectName: null } });
    const r = mount(AppHeader, { view: "calc" });
    expect(r.textContent).toContain(t("header.untitled"));
    expect(mount(PricePanel).querySelector(".cur")!.getAttribute("title")).toBe(t("header.currencyFromSettings"));
  });
});

describe("AppHeader tabs", () => {
  test("every tab has an icon and its name as text, which is its accessible name", () => {
    seed();
    const r = mount(AppHeader, { view: "calc" });
    const btns = [...r.querySelectorAll<HTMLElement>("[role=tab]")];
    expect(btns).toHaveLength(4);
    for (const b of btns) {
      expect(b.querySelector("svg")).not.toBeNull();
      expect(b.querySelector("span")!.textContent!.trim()).toBeTruthy();
      expect(b.getAttribute("aria-label")).toBeNull(); // the text names it, with the count when there is one
    }
  });
});
