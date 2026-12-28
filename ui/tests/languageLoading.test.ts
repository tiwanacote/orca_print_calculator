// The texts of every language but English come from the host, a file of the plugin's package, when the language is needed.
// tests/setup.ts puts them all in place for the other tests: here the modules are loaded again, so the page starts with English alone.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { h, nextTick, type App as VueApp } from "vue";
import { HOST, plates, settings as fxSettings } from "../src/mock/fixtures";
import { es } from "../src/i18n/es";
import { languages } from "../src/i18n/languages";
import { column } from "../src/i18n/messages";
import type { HostState } from "../src/state/types";

type Cmd = { type: string; id: number; cmd: string; args: { language: string } };
type Page = { S: typeof import("../src/state/store"); i18n: typeof import("../src/i18n"); toasts: () => { title: string; action?: { label: string; run: () => void } }[] };
const en = column(0);
const flush = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); for (let i = 0; i < 6; i++) { await nextTick(); await Promise.resolve(); } };

let page: Page, stop: (() => void) | null = null, app: VueApp | null = null, root: HTMLElement | null = null;
let sent: Cmd[] = [], deliver: (m: unknown) => void = () => undefined;
const asked = (): string[] => sent.filter((m) => m.cmd === "get_language").map((m) => m.args.language);
const state = (over: Partial<HostState> = {}, appLanguage: string | null = null): HostState =>
  ({ host: { ...HOST, appLanguage }, plates: plates(), settings: { ...fxSettings(), language: "auto", spoolman: { ...fxSettings().spoolman, url: "" } }, quotes: [], spooler: null, ...over }) as HostState;

/** Answers get_state with `s`; get_language waits for answer() unless `auto`. */
function install(s: HostState | "host_error", auto = false): void {
  const handlers: ((m: unknown) => void)[] = [];
  deliver = (m) => handlers.forEach((fn) => fn(m));
  window.orca = {
    onMessage: (cb) => { handlers.push(cb); },
    postMessage: (raw) => {
      const m = raw as Cmd;
      if (m.type !== "cmd") return;
      sent.push(m);
      if (m.cmd === "get_state") setTimeout(() => deliver(s === "host_error" ? { type: "res", id: m.id, ok: false, error: s } : { type: "res", id: m.id, ok: true, data: s }), 5);
      else if (m.cmd === "get_language") { if (auto) setTimeout(() => answer(m.args.language), 5); }
      else setTimeout(() => deliver({ type: "res", id: m.id, ok: true, data: {} }), 5);
    },
  };
}
const last = (language: string): Cmd => sent.filter((m) => m.cmd === "get_language" && m.args.language === language).reverse()[0]!;
const answer = (language: string): void => deliver({ type: "res", id: last(language).id, ok: true, data: { texts: languages[language as keyof typeof languages] } });
const refuse = (language: string, error = "missing"): void => deliver({ type: "res", id: last(language).id, ok: false, error });
async function mount(): Promise<void> {
  const [{ default: App }, { createOrcaApp }] = await Promise.all([import("../src/App.vue"), import("../src/orcaUi")]);
  root = document.body.appendChild(document.createElement("div"));
  app = createOrcaApp({ render: () => h(App) });
  app.mount(root);
}
const pending = (): boolean => document.documentElement.classList.contains("language-pending");
const browser = (language: string) => vi.spyOn(navigator, "language", "get").mockReturnValue(language);

beforeEach(async () => {
  vi.resetModules();
  const [S, i18n, toast] = await Promise.all([import("../src/state/store"), import("../src/i18n"), import("@orca-plugins/ui-foundation/src/components/toast")]);
  page = { S, i18n, toasts: () => [...toast.toastList.list] as never };
  sent = [];
  document.documentElement.lang = "en";
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(async () => {
  await flush(2000);
  app?.unmount(); root?.remove(); app = null; root = null; stop?.(); stop = null; delete window.orca; document.body.innerHTML = "";
  vi.useRealTimers(); vi.restoreAllMocks();
});

describe("starting", () => {
  test("in English nothing is asked for", async () => {
    install(state({}, "en_US"));
    stop = page.S.init();
    await flush(20);
    expect(page.S.store.status).toBe("ready");
    expect(asked()).toEqual([]);
  });
  test("the page waits for OrcaSlicer's language, then opens in it", async () => {
    install(state({}, "es_AR"));
    stop = page.S.init();
    await flush(20);
    expect(asked()).toEqual(["es"]);
    expect(page.S.store.status).toBe("loading");
    answer("es");
    await flush();
    expect(page.S.store.status).toBe("ready");
    expect(page.i18n.currentLocale()).toBe("es");
    expect(document.documentElement.lang).toBe("es");
    expect(page.i18n.t("nav.quotes")).toBe(es["nav.quotes"]);
  });
  test("the saved language wins, and is the only one asked for", async () => {
    browser("pl");
    install(state({ settings: { ...fxSettings(), language: "it" } } as never, "de"), true);
    stop = page.S.init();
    await flush(50);
    expect(asked()).toEqual(["it"]);
    expect(page.i18n.currentLocale()).toBe("it");
  });
  test("the first settings take their currency and the name of the first channel from the language", async () => {
    install(state({ settings: null, quotes: null }, "pt_BR"), true);
    stop = page.S.init();
    await flush(50);
    expect(page.S.liveCurrency.value).toBe("BRL");
    expect(page.S.store.settings.channels[0]!.name).toBe(languages["pt-BR"]["channel.directName"]);
  });
  test("a slice that ends while the texts are on their way is not undone by the state read before it", async () => {
    install(state({ plates: [] }, "es"));
    stop = page.S.init();
    await flush(20);
    deliver({ type: "event", name: "plates", data: { plates: plates() } });
    deliver({ type: "event", name: "host", data: { kind: "PresetSelected", host: { ...HOST, projectName: "Later", appLanguage: "es" } } });
    answer("es");
    await flush();
    expect(page.S.store.plates.map((p) => p.index)).toEqual(plates().map((p) => p.index));
    expect(page.S.store.host.projectName).toBe("Later");
    deliver({ type: "event", name: "plates", data: { plates: [] } }); // and later ones run at once
    expect(page.S.store.plates).toEqual([]);
  });
  test("a language that cannot be read leaves a working page in English, says so once, and can be tried again", async () => {
    install(state({}, "es"));
    stop = page.S.init();
    await flush(20);
    refuse("es");
    await flush();
    expect(page.S.store.status).toBe("ready");
    expect(page.i18n.currentLocale()).toBe("en");
    expect(page.toasts().map((x) => x.title)).toEqual([en["language.failed"]]);
    page.S.patchSettings({ onboarded: true }); // another setting changes: neither asked for nor told again
    await flush(1000);
    expect(asked()).toEqual(["es"]);
    page.toasts()[0]!.action!.run();
    answer("es");
    await flush();
    expect(asked()).toEqual(["es", "es"]);
    expect(page.i18n.currentLocale()).toBe("es");
  });
  test("a host that never sends the texts holds the page for ten seconds, not for ever", async () => {
    install(state({}, "ru"));
    stop = page.S.init();
    await flush(9000);
    expect(page.S.store.status).toBe("loading");
    await flush(1100);
    expect(page.S.store.status).toBe("ready");
    expect(page.toasts()[0]!.title).toBe(`${en["language.failed"]} ${en["host.error.timeout"]}`);
  });
  test("the error screen follows the browser's language, and says nothing more when that fails too", async () => {
    browser("es-MX");
    install("host_error");
    stop = page.S.init();
    await flush(20);
    expect(page.S.store.status).toBe("error");
    expect(asked()).toEqual(["es"]);
    refuse("es");
    await flush();
    expect(page.toasts()).toEqual([]);
    void page.S.loadState();
    await flush(20);
    expect(asked()).toEqual(["es", "es"]);
    answer("es");
    await flush();
    expect(page.i18n.t("host.errorTitle")).toBe(es["host.errorTitle"]);
  });
});

describe("the texts on screen", () => {
  test("English is held back while the page starts in another language", async () => {
    browser("es");
    install(state({}, "es"));
    await mount();
    expect(pending()).toBe(true);
    await flush(20);
    expect(pending()).toBe(true);
    answer("es");
    await flush();
    expect(pending()).toBe(false);
    expect(document.querySelector("[role=tab]")!.textContent).toContain(es["nav.calc"]);
  });
  test("picking a language changes the page when its texts arrive; until then it stays as it is", async () => {
    install(state({}, "en"));
    await mount();
    await flush(20);
    page.S.setLanguage("es");
    await flush();
    expect(page.S.store.settings.language).toBe("es");
    expect(pending()).toBe(false); // only while the page starts
    expect(document.querySelector("[role=tab]")!.textContent).toContain(en["nav.calc"]);
    answer("es");
    await flush();
    expect(document.querySelector("[role=tab]")!.textContent).toContain(es["nav.calc"]);
  });
  test("each language is asked for once", async () => {
    install(state({}, "en"), true);
    stop = page.S.init();
    await flush(20);
    for (const l of ["es", "de", "es", "en", "de"] as const) { page.S.setLanguage(l); await flush(20); expect(page.i18n.currentLocale()).toBe(l); }
    expect(asked()).toEqual(["es", "de"]);
  });
  test("the last language picked wins, whichever arrives first", async () => {
    install(state({}, "en"));
    stop = page.S.init();
    await flush(20);
    page.S.setLanguage("es");
    page.S.setLanguage("de");
    answer("de");
    await flush();
    expect(page.i18n.currentLocale()).toBe("de");
    answer("es");
    await flush();
    expect(page.i18n.currentLocale()).toBe("de");
  });
  test("one that failed is asked for again when it is picked again", async () => {
    install(state({}, "en"));
    stop = page.S.init();
    await flush(20);
    page.S.setLanguage("es");
    refuse("es");
    await flush();
    expect(page.i18n.currentLocale()).toBe("en");
    page.S.setLanguage("es");
    answer("es");
    await flush();
    expect(page.i18n.currentLocale()).toBe("es");
  });
});
