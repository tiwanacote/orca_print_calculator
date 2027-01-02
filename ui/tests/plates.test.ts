import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { h, nextTick, type App } from "vue";
import { createOrcaApp as createApp } from "../src/orcaUi";

vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: vi.fn() }));
import { call, BridgeError } from "../src/bridge";
import { newDraft } from "../src/state/defaults";
import { store } from "../src/state/store";
import { clearToasts, toastList as toasts } from "@orca-plugins/ui-foundation/src/components/toast";
import { setLocale } from "../src/i18n";
import { buildScenario, type ScenarioName } from "../src/mock/scenarios";
import { spoolman } from "../src/mock/fixtures";
import PlateList from "../src/components/plates/PlateList.vue";
import PlateNotices from "../src/components/plates/PlateNotices.vue";
import AppHeader from "../src/components/AppHeader.vue";
// what the calculator shows above and in the Plates panel: the page notices, then the list
const Plates = { render: () => [h(PlateNotices), h(PlateList)] };
import ImportButton from "../src/components/plates/ImportButton.vue";
import { importFile, importState, checkFile } from "../src/components/plates/importFlow";
import { settle } from "./pv";

let app: App | null = null;
let root: HTMLElement;
const flush = async () => { for (let i = 0; i < 5; i++) { await nextTick(); await Promise.resolve(); } };

function seed(name: ScenarioName, sm = true): void {
  const { state } = buildScenario(name);
  store.host = state.host;
  store.plates = state.plates;
  store.pendingPlates = null;
  store.settings = state.settings!;
  store.draft = newDraft(state.settings!);
  store.quotes = [];
  store.spooler = state.spooler;
  store.spoolman = sm ? { state: "ok", data: spoolman(), error: null } : { state: "unset", data: { currency: "BRL", filaments: [], spools: [] }, error: null };
}
const mount = async (c: unknown, props: Record<string, unknown> = {}) => { app = createApp({ render: () => h(c as never, props) }); app.mount(root); await flush(); };

beforeEach(() => { root = document.createElement("div"); document.body.appendChild(root); setLocale("en"); clearToasts(); vi.mocked(call).mockReset(); importState.phase = "idle"; });
afterEach(() => { app?.unmount(); app = null; root.remove(); });

describe("PlateList rendering", () => {
  test("ok: one card per plate with name, chips, cost and no price figure or stale class", async () => {
    seed("ok");
    await mount(PlateList);
    const cards = root.querySelectorAll("article");
    expect(cards).toHaveLength(3);
    expect(cards[0]!.textContent).toContain("Plate 1");
    expect(cards[2]!.textContent).toContain("Plate 3");
    expect(cards[0]!.querySelectorAll(".chip")).toHaveLength(2);
    expect(cards[0]!.querySelector(".cost")!.textContent).toMatch(/\d/);
    expect(cards[0]!.textContent).not.toContain("Copies"); // how often it is printed follows from what is ordered
    expect(root.textContent).toContain("3 plates");
    // the project name is said once, in the app bar
    store.status = "ready";
    const bar = document.body.appendChild(document.createElement("div"));
    const hdr = createApp({ render: () => h(AppHeader, { view: "calc" }) });
    hdr.mount(bar); await flush();
    expect(bar.textContent).toContain("Desk organizer");
    hdr.unmount(); bar.remove();
    expect(root.querySelector(".stale, [class*=price-figure]")).toBeNull();
    expect(root.textContent).not.toContain("May be out of date");
  });
  test("stale: badge on every card and a project-wide alert", async () => {
    seed("stale");
    await mount(Plates);
    expect(root.textContent!.match(/May be out of date/g)).toHaveLength(3);
    expect(root.querySelector("[role=status]")?.textContent).toContain("Plates may be out of date");
  });
  test("unknown: time and grams say so in words, marked as a gap, never 0", async () => {
    seed("unknown");
    await mount(PlateList);
    const meta = root.querySelector(".meta")!;
    expect(meta.textContent).toContain("time unknown");
    expect(meta.textContent).toContain("weight unknown");
    expect(meta.querySelectorAll(".gap")).toHaveLength(2);
    expect(meta.textContent).not.toMatch(/\b0 ?(g|s|m)\b/);
  });
  test("imported: shows from-file provenance and the info alert", async () => {
    seed("imported");
    await mount(Plates);
    expect(root.querySelector("article")!.textContent).toContain("from desk-organizer.gcode.3mf");
    expect(root.querySelector("[role=status]")?.textContent).toContain("Plates from desk-organizer.gcode.3mf");
  });
  test("empty: EmptyState with the import button", async () => {
    seed("empty");
    await mount(PlateList);
    expect(root.querySelector("article")).toBeNull();
    expect(root.textContent).toContain("Open a project to price it");
    expect(root.textContent).toContain("Import sliced file");
  });
});

describe("controls", () => {
  test("include toggles the draft and shows Not included", async () => {
    seed("ok");
    await mount(PlateList);
    const box = root.querySelector<HTMLInputElement>("input[type=checkbox]")!;
    box.checked = false;
    box.dispatchEvent(new Event("change"));
    await flush();
    expect(store.draft.plates[0]!.include).toBe(false);
    expect(root.querySelector("article")!.textContent).toContain("Not included");
  });
  test("a quote from before products shows the copies it was saved with, and the cost caption", async () => {
    seed("ok");
    store.draft = { ...store.draft, byPlates: true, plates: { 0: { include: true, copies: 2 } } };
    await mount(PlateList);
    expect(root.querySelector("article [data-testid=plate-copies]")!.textContent).toBe("Copies per run: 2");
    expect(root.querySelector("article")!.textContent).toContain("cost × 2");
  });
});

describe("chips, rows and picker", () => {
  test("chip toggles the material rows; no price source is marked", async () => {
    seed("ok");
    await mount(PlateList);
    const chip = root.querySelector<HTMLButtonElement>(".chip")!;
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(root.querySelector(".rows")).toBeNull();
    chip.click(); await flush();
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    expect(root.querySelector(".rows")).not.toBeNull();
    expect(root.querySelectorAll(".mrow").length).toBeGreaterThan(0);
  });
  test("a material row names its preset cleanly in the text, the tooltip and the accessible name", async () => {
    seed("ok");
    store.plates = store.plates.map((p, i) => (i ? p : { ...p, slots: p.slots.map((s, j) => (j ? s : { ...s, preset: "_local/spooler/PLA (#12) Silk @Snapmaker U1" })) }));
    await mount(PlateList);
    root.querySelector<HTMLButtonElement>(".chip")!.click(); await flush();
    const row = root.querySelector(".mrow")!;
    const name = row.querySelector(".preset")!;
    expect(name.textContent!.trim()).toBe("PLA Silk");
    expect(name.getAttribute("title")).toBe("PLA Silk");
    expect(row.getAttribute("aria-label")).toBe("1 PLA Silk");
    expect(row.outerHTML).not.toMatch(/#12|_local|@Snapmaker/);
  });
  test("choosing a filament keeps it for every plate with this preset and color; reset goes back to the general cost", async () => {
    seed("ok");
    await mount(PlateList);
    root.querySelector<HTMLButtonElement>(".chip")!.click(); await flush();
    root.querySelector<HTMLButtonElement>(".mrow .actions button")!.click(); await settle();
    const opts = [...document.querySelectorAll<HTMLElement>(".oui-listbox-option")];
    expect(opts.map((o) => o.querySelector<HTMLElement>("[data-filament]")!.dataset.filament)).toEqual(["general", "fil-white", "fil-green", "fil-black", "fil-gold", "fil-blue", "fil-tpu"]); // the same material first, then the nearest color
    opts.find((o) => o.querySelector("[data-filament='fil-black']"))!.click(); await settle();
    expect(store.settings.filamentPicks).toEqual({ "Generic PLA @U1|#e8e8e8": "fil-black", "Generic PETG (#12)|#2e6fbf": "fil-blue" });
    expect([...root.querySelectorAll("article")].map((a) => a.textContent!.includes("Prusament Galaxy Black"))).toEqual([true, true, true]);
    expect(root.querySelector(".mrow [data-priced-by]")?.textContent).toBe("own price");
    root.querySelector<HTMLButtonElement>("[data-testid=filament-reset]")!.click(); await flush();
    expect(store.settings.filamentPicks).toEqual({ "Generic PETG (#12)|#2e6fbf": "fil-blue" });
    expect(root.querySelector(".mrow")?.textContent).toContain("R$90.00/kg");
    expect(root.querySelector(".mrow [data-priced-by]")?.textContent).toBe("general cost");
  });
  test("the general cost is an option of its own, and the one in use is the one highlighted", async () => {
    seed("ok");
    await mount(PlateList);
    const selected = () => document.querySelector<HTMLElement>(".oui-listbox-option[aria-selected='true'] [data-filament]")?.dataset.filament;
    root.querySelector<HTMLButtonElement>(".chip")!.click(); await flush();
    root.querySelector<HTMLButtonElement>(".mrow .actions button")!.click(); await settle();
    expect(selected()).toBe("fil-white");
    document.querySelector<HTMLElement>("[data-filament=general]")!.click(); await settle();
    expect(store.settings.filamentPicks).toEqual({ "Generic PETG (#12)|#2e6fbf": "fil-blue" });
    root.querySelector<HTMLButtonElement>(".mrow .actions button")!.click(); await settle();
    expect(selected()).toBe("general");
  });
  test("a cost taken from the OrcaSlicer preset says so, and what to do instead", async () => {
    seed("noSpoolman");
    await mount(PlateList);
    root.querySelector<HTMLButtonElement>(".chip")!.click(); await flush();
    expect(root.querySelector(".mrow [data-priced-by]")?.textContent).toBe("Orca preset");
    expect(root.querySelector(".mrow .hint")?.textContent).toContain("Set a general cost or choose a filament.");
  });
  test("picker search filters and keyboard Enter picks the best filament", async () => {
    seed("ok");
    await mount(PlateList);
    root.querySelector<HTMLButtonElement>(".chip")!.click(); await flush();
    root.querySelector<HTMLButtonElement>(".mrow .actions button")!.click(); await settle();
    const input = document.querySelector<HTMLInputElement>("[role=dialog] input[type=text]")!;
    input.value = "sunlu"; input.dispatchEvent(new Event("input")); await settle();
    expect([...document.querySelectorAll<HTMLElement>(".oui-listbox-option .opt")].map((o) => o.dataset.filament)).toEqual(["fil-white", "fil-gold"]);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await settle();
    expect(store.settings.filamentPicks["Generic PLA @U1|#e8e8e8"]).toBe("fil-white");
  });
});

describe("import", () => {
  test("checkFile: extension and size are checked before reading", () => {
    expect(checkFile({ name: "a.stl", size: 10 })).toContain(".gcode.3mf");
    expect(checkFile({ name: "A.3MF", size: 200 * 1024 * 1024 })).toContain("100 MB");
    expect(checkFile({ name: "A.3MF", size: 1000 })).toBeNull();
  });
  test("wrong file: toast, host never called, plates untouched", async () => {
    seed("ok");
    const before = store.plates;
    await importFile(new File(["x"], "model.stl"));
    expect(call).not.toHaveBeenCalled();
    expect(toasts.list[0]!.tone).toBe("error");
    expect(store.plates).toBe(before);
  });
  test.each([["not_zip", "Pick a sliced"], ["no_slice_info", "no slice data"], ["too_big", "100 MB"], ["boom", "Couldn't read"]])("host error %s maps to its message and leaves plates", async (code, text) => {
    seed("ok");
    const before = store.plates;
    vi.mocked(call).mockRejectedValue(new BridgeError(code));
    await importFile(new File(["PK"], "x.3mf"));
    await flush();
    expect(toasts.list[0]!.title).toContain(text);
    expect(store.plates).toBe(before);
    expect(importState.phase).toBe("idle");
  });
  test("zero plates in a valid file counts as notSliced", async () => {
    seed("ok");
    vi.mocked(call).mockResolvedValue({ plates: [] });
    await importFile(new File(["PK"], "x.3mf"));
    await flush();
    expect(toasts.list[0]!.title).toContain("no slice data");
    expect(store.plates).toHaveLength(3);
  });
  test("success sends name and base64 and replaces plates", async () => {
    seed("ok");
    const imported = buildScenario("imported").state.plates.slice(0, 1);
    vi.mocked(call).mockResolvedValue({ plates: imported });
    await importFile(new File(["PK"], "Part.GCODE.3MF"));
    await flush();
    expect(call).toHaveBeenCalledWith("import_sliced", { name: "Part.GCODE.3MF", b64: btoa("PK") });
    expect(store.plates).toHaveLength(1);
  });
  test("button is a native file input trigger with .3mf accept", async () => {
    seed("ok");
    await mount(ImportButton);
    expect(root.querySelector("input[type=file]")!.getAttribute("accept")).toBe(".3mf");
    expect(root.querySelector("button")!.textContent).toContain("Import sliced file");
  });
});
