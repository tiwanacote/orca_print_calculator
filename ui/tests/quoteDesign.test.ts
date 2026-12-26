// A quote's own design, row details and photos, from the preview to disk and back; and the shop's gallery of designs in Settings.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";
import { BridgeError, call } from "../src/bridge";
import QuotePreview from "../src/components/quotes/QuotePreview.vue";
import SheetSettings from "../src/components/settings/SheetSettings.vue";
import { setLocale, t } from "../src/i18n";
import { exportText, isDirty, printQuote, sheetFor } from "../src/quoteFlow";
import { addDesign, deleteDesign, designFile } from "../src/state/designs";
import { duplicateQuote, openQuote, saveDetails, saveQuote } from "../src/state/quotes";
import { closePreview, store } from "../src/state/store";
import { BUILTIN, MAX_TEMPLATES, MAX_TEMPLATE_BYTES, designOf, forgetFiles, loadAssets } from "../src/state/templates";
import type { SavedQuote } from "../src/state/types";
import { mount, txt } from "./priceKit";
import { choose, optionLabels, selectedLabel, settle } from "./pv";
import { sale } from "./saleKit";

vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: vi.fn() }));
const toasts = vi.hoisted(() => ({ list: [] as { title: string; body?: string; tone?: string; action?: { run: () => void } }[] }));
vi.mock("@orca-plugins/ui-foundation/src/components", async (orig) => {
  const real = await orig<typeof import("@orca-plugins/ui-foundation/src/components")>();
  return { ...real, showToast: (x: (typeof toasts.list)[number]) => { toasts.list.push(x); return real.showToast(x as never); } };
});
const photo = vi.hoisted(() => ({ result: { ok: true, logo: "data:image/png;base64,iVBORw0KGgo=" } as { ok: boolean; logo?: string; error?: string } }));
vi.mock("../src/logoFile", async (orig) => ({ ...(await orig<typeof import("../src/logoFile")>()), photoFromFile: () => Promise.resolve(photo.result) }));

const last = () => toasts.list[toasts.list.length - 1];
const disk = new Map<string, string>();
const files: string[] = [];
let saves = 0;
let failSave: string | null = null;
const mounts: ReturnType<typeof mount>[] = [];
const view = (c: Parameters<typeof mount>[0]): HTMLElement => { const m = mount(c); mounts.push(m); return m.root; };
const button = (el: Element, label: string) => [...el.querySelectorAll("button")].find((b) => txt(b) === label)!;
const field = (el: Element, label: string, nth = 0) => {
  const l = [...el.querySelectorAll("label")].filter((x) => txt(x) === label)[nth]!;
  return el.querySelector<HTMLInputElement>(`#${CSS.escape(l.htmlFor)}`)!;
};
async function type(input: HTMLInputElement, value: string): Promise<void> { input.value = value; input.dispatchEvent(new Event("input", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); await nextTick(); }
const paper = (el: Element): string => { const s = el.querySelector(".desk .quote-sheet, .se-preview .quote-sheet")!; return txt((s.shadowRoot?.querySelector("body") ?? s) as Element); };
const html = (text: string, name = "My_design.html"): File => new File([text], name, { type: "text/html" });

beforeEach(() => {
  sale();
  forgetFiles();
  disk.clear();
  files.length = 0;
  toasts.list.length = 0;
  saves = 0;
  failSave = null;
  photo.result = { ok: true, logo: "data:image/png;base64,iVBORw0KGgo=" };
  store.settings.ui.sheetMode = "summary";
  vi.mocked(call).mockImplementation((async (cmd: string, a: { quotes: SavedQuote[]; text: string; kind: string; id: string }) => {
    const key = `${a?.kind}/${a?.id}`;
    if (cmd === "save_quotes") {
      if (failSave) throw new BridgeError(failSave);
      saves += 1;
      return { quotes: JSON.parse(JSON.stringify(a.quotes)) as SavedQuote[] };
    }
    if (cmd === "put_file") { disk.set(key, a.text); return {}; }
    if (cmd === "delete_file") { disk.delete(key); return {}; }
    if (cmd === "get_file") { if (!disk.has(key)) throw new BridgeError("missing"); return { text: disk.get(key) }; }
    if (cmd === "export_file") { files.push(a.text); return { path: "out.html" }; }
    return {};
  }) as never);
});
afterEach(() => {
  mounts.splice(0).forEach(({ app, root }) => { app.unmount(); root.remove(); });
  closePreview();
  vi.useRealTimers();
  vi.restoreAllMocks();
  setLocale("en");
});

async function quote(): Promise<SavedQuote> { store.draft = { ...store.draft, title: "Bracket" }; return (await saveQuote())!; }
/** The sheet of a saved quote on screen, without the print dialog that Print opens from the list. */
function showPreview(q: SavedQuote): SavedQuote { openQuote(q.id); store.previewQuote = JSON.parse(JSON.stringify(q)) as SavedQuote; store.preview = true; return store.previewQuote; }
async function preview(q: SavedQuote): Promise<HTMLElement> { showPreview(q); const root = view(QuotePreview); await settle(); return root; }

describe("saving a quote's sheet edits", () => {
  test("only the details change: price, number and dates stay, and the draft stays clean", async () => {
    const q = await quote();
    openQuote(q.id);
    const saved = (await saveDetails(q, { templateId: "modern", rows: { all: { material: "PLA", label: "  " } } }))!;
    const { details, ...rest } = saved;
    expect(details).toEqual({ templateId: "modern", rows: { all: { material: "PLA" } } });
    expect(rest).toEqual(q);
    expect(store.quotes).toEqual([saved]);
    expect(store.draft.details).toEqual(details);
    expect(isDirty()).toBe(false);
  });
  test("nothing changed, nothing written; clearing everything removes the key", async () => {
    const q = await quote();
    const before = saves;
    expect(await saveDetails(q, { rows: { all: {} } })).toBe(q);
    expect(saves).toBe(before);
    const with1 = (await saveDetails(q, { rows: { all: { color: "Red" } } }))!;
    expect(await saveDetails(with1, {})).toEqual(q);
  });
  test("they survive saving the quote again, and go with a copy", async () => {
    const q = (await saveDetails(await quote(), { rows: { all: { color: "Red" } } }))!;
    openQuote(q.id);
    store.draft = { ...store.draft, note: "changed" };
    const again = (await saveQuote())!;
    expect(again).toMatchObject({ id: q.id, note: "changed", details: { rows: { all: { color: "Red" } } } });
    await duplicateQuote(again.id);
    if (store.quotes.length < 2) await saveQuote(true);
    expect(store.quotes).toHaveLength(2);
    for (const x of store.quotes) expect(x.details).toEqual(q.details);
  });
  test("a failed write reports null, keeps the quote as it was and the sheet open", async () => {
    const q = await quote();
    const sheet = showPreview(q);
    failSave = "storage";
    expect(await saveDetails(q, { rows: { all: { color: "Red" } } })).toBeNull();
    expect(store.quotes[0]!.details).toBeUndefined();
    expect(store.previewQuote).toEqual(sheet);
    expect(store.preview).toBe(true);
  });
});

/** The sheet row of the one plate, a loose part nobody counted. */
const ROW = "part:plate:0";
describe("the panel beside the preview", () => {
  test("edits show at once, print saves them first, and reopening brings them back", async () => {
    const q = await quote();
    const root = await preview(q);
    expect(paper(root)).toContain("Bracket");
    expect(field(root, t("details.label")).placeholder).toBe("Bracket");
    await type(field(root, t("details.label")), "Shelf bracket");
    await type(field(root, t("sheet.color")), "Red");
    expect(paper(root)).toContain("Shelf bracket");
    expect(paper(root)).toContain("Red");
    expect(store.quotes[0]!.details).toBeUndefined();
    const printed: (string | undefined)[] = [];
    vi.spyOn(window, "print").mockImplementation(() => { printed.push(store.quotes[0]!.details?.rows?.[ROW]?.label); });
    button(root, t("sheet.printPdf")).click();
    await vi.waitFor(() => expect(printed).toEqual(["Shelf bracket"]));
    expect(store.quotes[0]!.updatedAt).toBe(q.updatedAt);
    expect(store.preview).toBe(true);
    mounts.splice(0).forEach(({ app, root: r }) => { app.unmount(); r.remove(); });
    const later = await preview(store.quotes[0]!);
    expect(field(later, t("sheet.color")).value).toBe("Red");
  });
  test("material and color come from the slice on request, and typed text stays", async () => {
    store.plates[0]!.slots[0]!.color = "#FFFFFF";
    const root = await preview(await quote());
    expect(paper(root)).not.toContain("PETG");
    await type(field(root, t("manual.material")), "Recycled PETG");
    root.querySelector<HTMLButtonElement>('[data-testid="fill-details"]')!.click();
    await nextTick();
    expect(field(root, t("manual.material")).value).toBe("Recycled PETG");
    expect(field(root, t("sheet.color")).value).toBe("White");
    expect(root.querySelector('[data-testid="fill-details"]')).toBeNull();
  });
  test("a design for this quote only, kept when leaving without printing", async () => {
    const q = await quote();
    const root = await preview(q);
    expect(selectedLabel(root)).toBe(t("details.designDefault", { name: t("design.classic") }));
    expect(await optionLabels(root)).toEqual([t("details.designDefault", { name: t("design.classic") }), t("design.classic"), t("design.modern"), t("design.compact")]);
    await choose(root, t("design.modern"));
    expect(root.querySelector(".desk .quote-sheet")!.shadowRoot).not.toBeNull();
    expect(paper(root)).toContain(sheetFor(q)!.total.value);
    mounts.splice(0).forEach(({ app, root: r }) => { app.unmount(); r.remove(); });
    await vi.waitFor(() => expect(store.quotes[0]!.details).toEqual({ templateId: "modern" }));
    expect(store.settings.sheet.templateId).toBeUndefined();
    expect(exportText(store.quotes[0]!, "html")!.text).toContain("Content-Security-Policy");
  });
  test("a photo is stored as a file, shown on the sheet, and only its id is in the quote", async () => {
    const root = await preview(await quote());
    const input = root.querySelector<HTMLInputElement>('[data-testid="photo-file"]')!;
    const pick = async (): Promise<void> => {
      button(root, t(root.querySelector(".qd-thumb") ? "details.photoReplace" : "details.photoAdd")).click();
      Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "p.png")] });
      input.dispatchEvent(new Event("change"));
      await settle();
    };
    photo.result = { ok: false, error: "type" };
    await pick();
    expect(last()!.title).toBe(t("sheet.logoError.type"));
    photo.result = { ok: true, logo: "data:image/png;base64,iVBORw0KGgo=" };
    await pick();
    expect(disk.size).toBe(1);
    expect(root.querySelector<HTMLImageElement>(".desk > .quote-sheet td img")!.src).toContain("data:image/png");
    button(root, t("sheet.saveHtml")).click();
    await vi.waitFor(() => expect(files).toHaveLength(1));
    expect(files[0]).toContain("data:image/png;base64,iVBORw0KGgo=");
    const id = store.quotes[0]!.details!.rows![ROW]!.photo!;
    expect(disk.has(`photo/${id}`)).toBe(true);
    expect(JSON.stringify(store.quotes)).not.toContain("base64");
    button(root, t("details.photoRemove")).click();
    await nextTick();
    expect(root.querySelector(".desk > .quote-sheet td img")).toBeNull();
  });
  test("printing waits for a design and a photo read from disk; one that is gone is said and replaced", async () => {
    disk.set("template/t-abcdef12", "<p>Mine {{total}}</p>");
    disk.set("photo/p-abcdef12", "data:image/png;base64,iVBORw0KGgo=");
    store.settings.sheet = { ...store.settings.sheet, templates: [{ id: "t-abcdef12", name: "Mine" }, { id: "t-gone1234", name: "Gone" }] };
    const q = (await saveDetails(await quote(), { templateId: "t-abcdef12", rows: { all: { photo: "p-abcdef12" } } }))!;
    const seen: string[] = [];
    vi.spyOn(window, "print").mockImplementation(() => { seen.push(paper(root)); });
    const root = view(QuotePreview);
    printQuote(q);
    await vi.waitFor(() => expect(seen).toEqual([`Mine ${sheetFor(q)!.total.value}`]));
    const gone = (await saveDetails(q, { templateId: "t-gone1234" }))!;
    showPreview(gone);
    await loadAssets(gone.details);
    await settle();
    expect(designOf(gone.details)).toEqual({ id: "classic", html: null, lost: true });
    expect(designOf({ templateId: "never-there" })).toMatchObject({ id: "classic", lost: true });
  });
  test("Escape inside the panel edits text; outside it closes the sheet", async () => {
    const root = await preview(await quote());
    field(root, t("sheet.color")).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(store.preview).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(store.preview).toBe(false);
  });
  test("a failed save does not print an unsaved sheet, and keeps what was typed", async () => {
    const root = await preview(await quote());
    await type(field(root, t("sheet.color")), "Red");
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    failSave = "storage";
    button(root, t("sheet.printPdf")).click();
    await settle();
    expect(print).not.toHaveBeenCalled();
    expect(field(root, t("sheet.color")).value).toBe("Red");
    failSave = null;
    button(root, t("sheet.printPdf")).click();
    await vi.waitFor(() => expect(print).toHaveBeenCalledOnce());
    expect(store.quotes[0]!.details).toEqual({ rows: { [ROW]: { color: "Red" } } });
  });
});

describe("the gallery in Settings", () => {
  const own = "<p>{{shop}} {{total}} {{field:Warranty|30 days}}</p>";
  test("upload: added, in use, its texts asked for and shown in the sample", async () => {
    const root = view(SheetSettings);
    const input = root.querySelector<HTMLInputElement>('[data-testid="design-file"]')!;
    Object.defineProperty(input, "files", { configurable: true, value: [html(own)] });
    input.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(store.settings.sheet.templates).toHaveLength(1));
    await settle();
    const { id, name } = store.settings.sheet.templates![0]!;
    expect(name).toBe("My design");
    expect(store.settings.sheet.templateId).toBe(id);
    expect(disk.get(`template/${id}`)).toBe(own);
    expect(JSON.stringify(store.settings)).not.toContain("{{");
    expect(field(root, "Warranty").value).toBe("30 days");
    await type(field(root, "Warranty"), "One year");
    expect(paper(root)).toContain("One year");
    expect((await quote()).sheet!.fields).toEqual({ Warranty: "One year" });
    await type(field(root, t("design.name")), "Spring");
    expect(store.settings.sheet.templates).toEqual([{ id, name: "Spring" }]);
    expect(designFile(id)).toEqual({ name: "quote-design-spring.html", text: own });
  });
  test("picking a card uses that design; the classic one downloads with its guide", async () => {
    const root = view(SheetSettings);
    root.querySelector<HTMLInputElement>('[data-design="compact"] input')!.click();
    await nextTick();
    expect(store.settings.sheet.templateId).toBe("compact");
    expect(root.querySelector(".se-preview > .quote-sheet")!.shadowRoot).not.toBeNull();
    button(root, t("design.download")).click();
    await vi.waitFor(() => expect(files).toHaveLength(1));
    expect(files[0]).toContain("{{labels.unitPrice}}");
    expect(files[0]).toContain(BUILTIN.compact.trim());
    expect(designFile("classic")!.name).toBe("quote-design-classic.html");
  });
  test("delete falls back to classic, and Undo brings the file and the choice back", async () => {
    const id = (await addDesign(html(own)))!;
    await deleteDesign(store.settings.sheet.templates![0]!);
    expect(store.settings.sheet).toMatchObject({ templates: [], templateId: "classic" });
    expect(disk.size).toBe(0);
    last()!.action!.run();
    await vi.waitFor(() => expect(store.settings.sheet).toMatchObject({ templates: [{ id, name: "My design" }], templateId: id }));
    expect(disk.get(`template/${id}`)).toBe(own);
  });
  test("what was left out or will print blank is said, once, and stays until closed", async () => {
    await addDesign(html(`<script>1</script><a href="https://x.example">a</a><p>{{shpo}}</p>`));
    expect(toasts.list).toHaveLength(1);
    const { body, tone } = toasts.list[0]!;
    expect(tone).toBe("warn");
    expect(body).toContain("script");
    expect(body).toContain("{{shpo}}");
    expect(body).toContain(t("design.noTotal"));
  });
  test("a file that cannot be a design is refused and nothing is written", async () => {
    const refused = async (f: File, title: string): Promise<void> => { expect(await addDesign(f)).toBeNull(); expect(last()).toMatchObject({ title, tone: "error" }); };
    await refused(new File(["x"], "a.docx"), t("design.error.type"));
    await refused(html("x".repeat(MAX_TEMPLATE_BYTES + 1)), t("design.error.size"));
    await refused(html("  "), t("design.error.read"));
    await refused(html("{{#rows}}x"), t("design.error.tag", { tag: "{{rows}}" }));
    store.settings.sheet = { ...store.settings.sheet, templates: Array.from({ length: MAX_TEMPLATES }, (_, i) => ({ id: `t-0000000${i}`, name: "x" })) };
    await refused(html(own), t("design.error.many", { max: MAX_TEMPLATES }));
    expect(disk.size).toBe(0);
  });
});
