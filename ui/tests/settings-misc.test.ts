import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";
import AboutSettings from "../src/components/settings/AboutSettings.vue";
import ExtrasCatalog from "../src/components/settings/ExtrasCatalog.vue";
import LanguageCurrency from "../src/components/settings/LanguageCurrency.vue";
import PrinterProfiles from "../src/components/settings/PrinterProfiles.vue";
import CostDefaults from "../src/components/settings/CostDefaults.vue";
import PricingDefaults from "../src/components/settings/PricingDefaults.vue";
import FirstRunChecklist from "../src/components/FirstRunChecklist.vue";
import SettingsView from "../src/views/SettingsView.vue";
import { t } from "../src/i18n";
import { openSettingsTab, settingsTab } from "../src/state/settingsTab";
import { store } from "../src/state/store";
import { byText, flush, installHost, lastToast, mountComponent, resetStore, type, unmountComponent } from "./settings-helpers";
import { choose } from "./pv";

beforeEach(() => { resetStore(); settingsTab.value = "spoolman"; });
afterEach(() => { unmountComponent(); vi.useRealTimers(); });

describe("printer profiles", () => {
  const row = (root: HTMLElement, name: string) => [...root.querySelectorAll<HTMLElement>("[data-printer]")].find((r) => r.querySelector(".pp-name")?.textContent === name)!;
  const dialog = () => document.querySelector<HTMLElement>(".printer-dialog")!;
  const input = (label: string) => { const l = [...dialog().querySelectorAll("label")].find((x) => x.textContent?.trim() === label)!; return document.getElementById(l.htmlFor) as HTMLInputElement; };

  test("the list names the current printer; its window shows the suggestion and reset returns to it", async () => {
    installHost();
    store.host = { ...store.host, printerModel: "Snapmaker U1", printerVendor: "Snapmaker" };
    store.settings = { ...store.settings, printers: { "Aaa Printer": { watts: 90, acquisitionMinor: null, lifetimeHours: null }, "Snapmaker U1": { watts: 300, acquisitionMinor: 450000, lifetimeHours: 5000 } } };
    const root = mountComponent(PrinterProfiles);
    expect([...root.querySelectorAll(".pp-name")].map((e) => e.textContent)).toEqual(["Aaa Printer", "Snapmaker U1"]);
    expect(row(root, "Snapmaker U1").textContent).toContain("Current");
    expect(row(root, "Snapmaker U1").textContent).toMatch(/300 W · \$4,500(\.00)? · 5,000 h/);
    expect(row(root, "Aaa Printer").textContent).not.toContain("Current");
    row(root, "Snapmaker U1").querySelector<HTMLElement>("button[aria-label='Edit Snapmaker U1']")!.click(); await flush();
    expect(dialog().textContent).toContain("Suggested:");
    dialog().querySelector<HTMLElement>("button[aria-label^='Reset']")!.click(); await flush();
    expect(store.settings.printers["Snapmaker U1"]!.watts).toBeNull();
    expect(store.settings.printers["Snapmaker U1"]!.acquisitionMinor).toBe(450000);
    dialog().querySelector<HTMLElement>("[data-testid=printer-done]")!.click(); await flush();
  });

  const model = () => dialog().querySelector<HTMLInputElement>("[data-testid=printer-model] [role=combobox]")!;
  const choices = async () => { dialog().querySelector<HTMLElement>("[data-testid=printer-model] .oui-select-dropdown")!.click(); await flush(); return [...document.querySelectorAll<HTMLElement>("[role=option]")]; };
  test("a new printer opens in its window and takes a model from the printers in OrcaSlicer", async () => {
    installHost();
    store.host = { ...store.host, printerModel: "Snapmaker U1", printerVendor: "Snapmaker", printerModels: ["Bambu Lab A1 mini", "Prusa MK4S", "Snapmaker U1"] };
    store.settings = { ...store.settings, printers: { "Prusa MK4S": { watts: 120, acquisitionMinor: 1, lifetimeHours: 1 } } };
    const root = mountComponent(PrinterProfiles);
    root.querySelector<HTMLElement>("[data-testid=printer-add]")!.click(); await flush();
    expect(dialog().textContent).toContain(t("printers.known"));
    expect(dialog().textContent).toContain(`${t("printers.modelList")} ${t("printers.modelHelp")}`);
    type(input("Name"), "Front desk"); await flush();
    const offered = await choices();
    expect(offered.map((o) => o.textContent)).toEqual(["Snapmaker U1Current", "Bambu Lab A1 mini"]); // the Prusa is already in the list
    offered[0]!.click(); await flush();
    const added = Object.entries(store.settings.printers).filter(([k]) => k !== "Prusa MK4S").map(([, p]) => p);
    expect(added).toEqual([{ watts: null, acquisitionMinor: null, lifetimeHours: null, name: "Front desk", model: "Snapmaker U1" }]);
    expect(model().value).toBe("Snapmaker U1");
    dialog().querySelector<HTMLElement>("[data-testid=printer-done]")!.click(); await flush();
    expect(row(root, "Front desk").textContent).toContain("Current");
  });

  test("a printer nobody named goes by its model, chosen or typed; a name of one's own stays", async () => {
    installHost();
    store.host = { ...store.host, printerModel: null, printerModels: ["Bambu Lab A1 mini", "Prusa MK4S"] };
    const root = mountComponent(PrinterProfiles);
    root.querySelector<HTMLElement>("[data-testid=printer-add]")!.click(); await flush();
    const names = () => [...root.querySelectorAll(".pp-name")].map((e) => e.textContent);
    expect(names()).toEqual([t("printers.newName")]);
    (await choices())[0]!.click(); await flush();
    expect(names()).toEqual(["Bambu Lab A1 mini"]);
    expect(dialog().textContent).toContain("Suggested: 60 W"); // the power follows the model
    type(model(), "Voron 2.4"); await flush();
    expect(names()).toEqual(["Voron 2.4"]);
    type(input("Name"), "Back room"); await flush();
    type(model(), "Voron Trident"); await flush();
    expect(names()).toEqual(["Back room"]);
    expect(Object.values(store.settings.printers)).toMatchObject([{ name: "Back room", model: "Voron Trident" }]);
  });

  test("with no printers from OrcaSlicer the model is typed", async () => {
    installHost();
    const root = mountComponent(PrinterProfiles);
    root.querySelector<HTMLElement>("[data-testid=printer-add]")!.click(); await flush();
    expect(dialog().querySelector("[role=combobox]")).toBeNull();
    expect(dialog().textContent).not.toContain(t("printers.modelList")); // there is no list to speak of
    type(input(t("printers.model")), "Prusa MK4S"); await flush();
    expect(Object.values(store.settings.printers)[0]).toMatchObject({ model: "Prusa MK4S" });
  });

  test("a printer OrcaSlicer reports and the list lacks is added with one click", async () => {
    installHost();
    store.host = { ...store.host, printerModel: "Snapmaker U1", printerVendor: "Snapmaker" };
    const root = mountComponent(PrinterProfiles);
    expect(root.textContent).toContain(t("printers.empty"));
    const missing = root.querySelector<HTMLElement>("[data-printer-missing]")!;
    expect(missing.textContent).toContain("Snapmaker U1");
    missing.querySelector("button")!.click(); await flush();
    expect(store.settings.printers).toEqual({ "Snapmaker U1": { watts: null, acquisitionMinor: null, lifetimeHours: null } });
    expect(root.querySelector("[data-printer-missing]")).toBeNull();
    expect(row(root, "Snapmaker U1").textContent).toMatch(/\$800(\.00)? · 5,000 h/); // the starting values for USD
    lastToast()!.action!.run(); await flush();
    expect(dialog().textContent).toContain("Edit Snapmaker U1");
  });

  test("remove shows an undo that restores the profile", async () => {
    installHost();
    const prof = { watts: 90, acquisitionMinor: null, lifetimeHours: null };
    store.settings = { ...store.settings, printers: { "Aaa Printer": prof } };
    const root = mountComponent(PrinterProfiles);
    (root.querySelector("button[aria-label='Remove Aaa Printer']") as HTMLElement).click();
    expect(store.settings.printers).toEqual({});
    lastToast()!.action!.run();
    expect(store.settings.printers["Aaa Printer"]).toEqual(prof);
  });
});

describe("extras catalog", () => {
  test("add, edit, remove with undo at the same index", async () => {
    installHost();
    const root = mountComponent(ExtrasCatalog);
    byText(root, "button", t("catalog.add"))!.click(); byText(root, "button", t("catalog.add"))!.click(); await flush();
    expect(store.settings.extrasCatalog).toHaveLength(2);
    type(root.querySelector(".ec-item input")!, "Ring"); await flush();
    expect(store.settings.extrasCatalog[0]!.label).toBe("Ring");
    (root.querySelector("button[aria-label='Remove Ring']") as HTMLElement).click(); await flush();
    expect(store.settings.extrasCatalog).toHaveLength(1);
    lastToast()!.action!.run();
    expect(store.settings.extrasCatalog.map((x) => x.label)).toEqual(["Ring", ""]);
  });
});

describe("costs", () => {
  test("each kind of cost is a group of its own, with an icon, what it is and its fields", () => {
    installHost();
    const root = mountComponent(CostDefaults);
    const groups = [...root.querySelectorAll<HTMLElement>("[data-cost]")];
    const labels = (g: HTMLElement) => [...g.querySelectorAll("label")].map((l) => l.textContent!.trim());
    expect(groups.map((g) => [document.getElementById(g.getAttribute("aria-labelledby")!)!.textContent, labels(g)])).toEqual([
      ["Electricity", ["Price per kWh"]],
      ["Maintenance", ["Cost per print hour"]],
      ["Overhead", ["Fixed cost per print hour"]],
      ["Labor", ["Labor rate", "Hands-on time per plate", "Setup time per order"]],
      ["Failures", ["Failure rate"]],
      ["Shipping", []], // the amount shows once somebody pays it
    ]);
    for (const g of groups) {
      expect(g.querySelector(".oui-tile svg"), g.dataset.cost).not.toBeNull();
      expect(g.querySelector("p")!.textContent!.length, g.dataset.cost).toBeGreaterThan(60);
    }
    expect(groups[0]!.textContent).toContain("on the Printers page");
  });
  test("Pricing has the same groups: an icon, what it does and its fields", () => {
    installHost();
    const root = mountComponent(PricingDefaults);
    const groups = [...root.querySelectorAll<HTMLElement>("[data-price]")];
    const labels = (g: HTMLElement) => [...g.querySelectorAll("label")].map((l) => l.textContent!.trim());
    expect(groups.map((g) => [document.getElementById(g.getAttribute("aria-labelledby")!)!.textContent, labels(g)])).toEqual([
      ["After slicing", ["After slicing"]], // the two lists keep their label for screen readers only: it is the title
      ["Profit", ["Markup"]],
      ["Profit per day", ["Expected per day and printer", "Hours with someone there", "Hours with nobody there"]],
      ["Price rounding", ["Price rounding"]],
      ["Minimum order", ["Minimum amount"]],
      ["Customer tax", ["Tax name", "Tax rate"]],
      ["Discount tiers", []],
    ]);
    for (const g of groups) {
      expect(g.querySelector(".oui-tile svg"), g.dataset.price).not.toBeNull();
      expect(g.querySelector("p")!.textContent!.length, g.dataset.price).toBeGreaterThan(60);
    }
    for (const id of ["start", "rounding"]) expect(root.querySelector(`[data-price=${id}] label`)!.closest(".oui-sr"), id).not.toBeNull();
    expect(root.querySelector("[data-price=tax]")!.textContent).toContain("on the Sales channels page");
  });
  test("After slicing says what each of its three choices does, with the quote's own name for what is left out", () => {
    installHost();
    const group = mountComponent(PricingDefaults).querySelector<HTMLElement>("[data-price=start]")!;
    expect([...group.querySelectorAll("dt")].map((e) => e.textContent)).toEqual(["A plate with several parts is one product", "Every part is quoted on its own", "Nothing until I choose"]);
    const helps = [...group.querySelectorAll("dd")].map((e) => e.textContent!);
    expect(helps).toHaveLength(3);
    for (const h of helps) expect(h.length).toBeGreaterThan(60);
    expect(helps[2]).toContain(`"${t("items.unquoted")}"`);
  });
  test("Price rounding says what each choice does, with an example in the shop's currency", async () => {
    installHost();
    store.settings = { ...store.settings, currency: "USD" };
    const root = mountComponent(PricingDefaults);
    const read = (tag: string) => [...root.querySelectorAll(`[data-price=rounding] ${tag}`)].map((e) => e.textContent!);
    expect(read("dt")).toEqual(["Exact", "Round to 3 significant digits", "Ends in 9", "Ends in 0 or 5"]);
    const examples = () => read("dd").map((x) => x.match(/[\d.,]*\d/g)!.filter((n) => n.length > 1)); // the amounts, not the 9 or the 0 and 5 of the text
    expect(examples()).toEqual([["123.41"], ["123.41", "124.00"], ["123.41", "129.99"], ["123.41", "125.00"]]);
    store.settings = { ...store.settings, currency: "CLP" }; await flush();
    expect(examples()).toEqual([["12,341"], ["12,341", "12,400"], ["12,341", "12,999"], ["12,341", "12,500"]]);
  });
  test("shipping says what each option does and writes the default; Not included clears the amount", async () => {
    installHost();
    const root = mountComponent(CostDefaults);
    const group = root.querySelector<HTMLElement>("[data-cost=shipping]")!;
    const pick = async (label: string) => { byText(group, "[role=radio]", label)!.click(); await flush(); };
    const names = [...group.querySelectorAll("[role=radio]")].map((b) => b.textContent!.trim());
    expect(names).toEqual(["Not included", "Customer pays", "I pay"]);
    expect([...group.querySelectorAll("dt")].map((e) => e.textContent)).toEqual(names);
    expect([...group.querySelectorAll("dd")].map((e) => e.textContent)).toEqual([t("shipping.noneHelp"), t("shipping.customerHelp"), t("shipping.absorbedHelp")]);
    expect(group.querySelector("input")).toBeNull();
    await pick("Customer pays");
    type(group.querySelector("input")!, "12"); await flush();
    expect(store.settings.defaults.shipping).toEqual({ mode: "customer", minor: 1200 });
    await pick("I pay");
    expect(store.settings.defaults.shipping).toEqual({ mode: "absorbed", minor: 1200 });
    await pick("Not included");
    expect(store.settings.defaults.shipping).toEqual({ mode: "none", minor: 0 });
  });
  test("maintenance and overhead, both per print hour, write each its own default", async () => {
    installHost();
    const root = mountComponent(CostDefaults);
    const box = (cost: string) => root.querySelector<HTMLInputElement>(`[data-cost=${cost}] input[type=text]`)!;
    type(box("maintenance"), "2"); type(box("overhead"), "3"); await flush();
    expect(store.settings.defaults).toMatchObject({ maintenancePerHourMinor: 200, fixedPerPrintHourMinor: 300 });
  });
});

describe("auto-save", () => {
  test("a burst of edits calls save_settings once after 600 ms", async () => {
    vi.useFakeTimers();
    const calls = installHost();
    const root = mountComponent(CostDefaults);
    const input = root.querySelectorAll<HTMLInputElement>("input[type=text]")[1]!;
    for (const v of ["1", "12", "123"]) { type(input, v); vi.advanceTimersByTime(100); }
    await vi.advanceTimersByTimeAsync(499);
    expect(calls.filter((c) => c.cmd === "save_settings")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2);
    await flush();
    expect(calls.filter((c) => c.cmd === "save_settings")).toHaveLength(1);
    expect(store.saveStatus).toBe("saved");
    expect(store.settings.defaults.maintenancePerHourMinor).toBe(12300);
  });

  test("view shows Saved, has no Save button, and one tab per group", async () => {
    installHost();
    store.saveStatus = "saved";
    const root = mountComponent(SettingsView);
    expect(root.querySelector(".status[role=status]")?.textContent).toContain("Saved");
    expect(byText(root, "button", "Save")).toBeUndefined();
    // the tabs select the groups; nothing leaves the page
    expect([...root.querySelectorAll<HTMLElement>("[role=tab]")].map((a) => a.dataset.section)).toEqual(["spoolman", "costs", "pricing", "channels", "printers", "sheet", "general"].map((id) => `settings-${id}`));
    expect(root.querySelectorAll(".grp")).toHaveLength(7); // every group is there, one shown at a time
    expect(root.querySelectorAll("[data-stub]")).toHaveLength(0);
  });
});

describe("anchors", () => {
  test("every settings anchor selects its group and the group keeps the settings-<id> id", async () => {
    installHost();
    const root = mountComponent(SettingsView);
    for (const id of ["spoolman", "costs", "pricing", "channels", "printers", "sheet", "general"]) {
      openSettingsTab(`settings-${id}`);
      await nextTick();
      expect(settingsTab.value, id).toBe(id);
      expect(root.querySelector(`#settings-${id}`), id).not.toBeNull();
    }
    // Language and About became General: the links made for them still land
    for (const old of ["language", "about"]) { openSettingsTab("settings-costs"); openSettingsTab(`settings-${old}`); expect(settingsTab.value, old).toBe("general"); }
    openSettingsTab("settings-extras"); // moved to its own top-level tab: leaves Settings where it was
    openSettingsTab("settings-requirements"); // folded into Connections: no page of its own
    expect(settingsTab.value).toBe("general");
  });
});

describe("first-run checklist", () => {
  test("steps complete as values are entered; Done sets onboarded", async () => {
    const calls = installHost({ spoolman_fetch: () => ({ currency: "BRL", filaments: [], spools: [] }) });
    const root = mountComponent(FirstRunChecklist);
    const done = () => [...root.querySelectorAll(".fr-mark")].map((e) => e.classList.contains("on"));
    expect(done()).toEqual([false, false, false]);
    expect(root.textContent).toContain(t("setup.permission"));
    byText(root, "button", t("setup.skip"))!.click(); await flush();
    expect(done()).toEqual([true, false, false]);
    expect(root.textContent).toContain("Using preset prices");
    type(root.querySelector("[data-row=energy] input")!, "0.95"); await flush();
    expect(store.settings.defaults.energyPerKwh).toBe("0.95");
    type(root.querySelector("[data-row=time] input")!, "30"); await flush();
    expect(done()).toEqual([true, true, true]);
    expect(store.settings.onboarded).toBe(false);
    byText(root, "button", t("setup.done"))!.click();
    expect(store.settings.onboarded).toBe(true);
    expect(calls.filter((c) => c.cmd === "spoolman_fetch")).toHaveLength(0);
  });

  test("detected Spooler address is offered and saved on click", async () => {
    installHost({ spoolman_fetch: () => ({ currency: "BRL", filaments: [], spools: [] }) });
    store.spooler = { url: "http://10.0.0.5:7912", presetToFilament: {} };
    const root = mountComponent(FirstRunChecklist);
    expect(root.textContent).toContain("Spooler uses Spoolman at http://10.0.0.5:7912.");
    byText(root, "button", t("setup.useSpoolman"))!.click(); await flush();
    expect(store.settings.spoolman.url).toBe("http://10.0.0.5:7912");
    expect(root.querySelector(".fr-mark")?.classList.contains("on")).toBe(true);
  });
});

describe("language and about", () => {
  test("switching language re-renders copy and saves the setting", async () => {
    installHost();
    const root = mountComponent(LanguageCurrency);
    expect(root.textContent).toContain("Language");
    await choose(root, "Português (Brasil)");
    expect(store.settings.language).toBe("pt-BR");
    expect(root.textContent).toContain("Idioma");
    expect(root.textContent).toContain("Moeda");
  });

  test("currency: typed code validated; Spoolman currency is read-only", async () => {
    installHost();
    const root = mountComponent(LanguageCurrency);
    const input = root.querySelector<HTMLInputElement>("input")!;
    type(input, "zz"); await flush();
    expect(root.textContent).toContain("Use a 3-letter currency code");
    type(input, "brl"); await flush();
    expect(store.settings.currency).toBe("BRL");
    store.spoolman = { ...store.spoolman, data: { ...store.spoolman.data, currency: "EUR" } };
    await flush();
    expect(root.querySelector("input")).toBeNull();
    expect(root.textContent).toContain("EUR from Spoolman");
  });

  test("reset all needs two clicks, then offers undo", async () => {
    installHost({ spoolman_fetch: () => ({ currency: null, filaments: [], spools: [] }) });
    store.settings = { ...store.settings, sheet: { ...store.settings.sheet, shopName: "Mine" } };
    const root = mountComponent(AboutSettings);
    const btn = () => root.querySelector<HTMLElement>("button.oui-btn-danger")!;
    btn().click(); await flush();
    expect(btn().textContent).toContain("Click again");
    expect(store.settings.sheet.shopName).toBe("Mine");
    btn().click(); await flush();
    expect(store.settings.sheet.shopName).toBe("");
    lastToast()!.action!.run();
    expect(store.settings.sheet.shopName).toBe("Mine");
  });

  test("reset keeps the quote counter: a deleted quote's number is never given out again (CALC-015)", async () => {
    installHost({ spoolman_fetch: () => ({ currency: null, filaments: [], spools: [] }) });
    store.settings = { ...store.settings, sheet: { ...store.settings.sheet, nextNo: 6 } };
    store.quotes = []; // quotes 1 to 5 were saved, then deleted
    const root = mountComponent(AboutSettings);
    const btn = () => root.querySelector<HTMLElement>("button.oui-btn-danger")!;
    btn().click(); await flush();
    btn().click(); await flush();
    expect(store.settings.sheet.nextNo).toBe(6);
  });

  test("the armed reset is announced in a status line, not by the button's own label (CALC-021)", async () => {
    installHost({ spoolman_fetch: () => ({ currency: null, filaments: [], spools: [] }) });
    const root = mountComponent(AboutSettings);
    const status = () => root.querySelector<HTMLElement>("[data-reset-status]");
    expect(status()?.textContent?.trim() ?? "").toBe("");
    root.querySelector<HTMLElement>("button.oui-btn-danger")!.click(); await flush();
    expect(status()!.textContent).toContain("Click again");
    expect(root.querySelector("button.oui-btn-danger")!.hasAttribute("aria-live")).toBe(false);
  });
});
