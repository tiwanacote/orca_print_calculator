// The drawing of a row of the Quote panel: the picture it starts with, there and on the customer's sheet, until the user picks a
// photo or leaves the row with none; and what a save keeps of it.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick, type App, type Component } from "vue";
import QuoteItems from "../src/components/price/QuoteItems.vue";
import QuotePreview from "../src/components/quotes/QuotePreview.vue";
import { clearToasts, toastList } from "@orca-plugins/ui-foundation/src/components/toast";
import { t } from "../src/i18n";
import { createMockHost } from "../src/mock/host";
import { sampleShape } from "../src/mock/shapes";
import { piecesImage, type Take } from "../src/plateShape";
import { exportText, sheetFor } from "../src/quoteFlow";
import { isDirty } from "../src/state/dirty";
import { openQuote, saveQuote } from "../src/state/quotes";
import { takesOf } from "../src/state/rowPictures";
import { cleanDetails, keepPhotos, shownPhoto, withDrawings, withPhoto } from "../src/state/sheet";
import { closePreview, patchDraft, quoteItems, resetDraft, setPlateControl, store } from "../src/state/store";
import { forgetFiles } from "../src/state/templates";
import type { SavedQuote } from "../src/state/types";
import { painted, stubCanvas } from "./canvas";
import { en, load, mount } from "./priceKit";
import { settle } from "./pv";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
vi.mock("../src/logoFile", async (orig) => ({ ...(await orig<typeof import("../src/logoFile")>()), photoFromFile: () => Promise.resolve({ ok: true, logo: PNG }) }));

const SIDE = "part:51de00000001", LAMP = "prod:1a0000000001";
const mounted: { app: App; root: HTMLElement }[] = [];
const show = (c: Component): HTMLElement => { const m = mount(c); mounted.push(m); return m.root; };
let host: ReturnType<typeof createMockHost>, failing = "";
beforeEach(() => {
  en(); clearToasts(); forgetFiles(); stubCanvas(); failing = "";
  host = createMockHost("ok");
  const post = host.postMessage.bind(host);
  host.postMessage = (m) => post(failing && (m as { cmd?: string }).cmd === failing ? ({ ...(m as object), cmd: "refused" }) as never : m);
  window.orca = host;
  load("products");
});
afterEach(() => {
  mounted.splice(0).forEach(({ app, root }) => { app.unmount(); root.remove(); });
  closePreview(); delete window.orca; document.body.innerHTML = "";
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

const takes = (id: string): Take[] => takesOf(quoteItems.value.rows.find((r) => r.id === id));
const square = (root: HTMLElement, id: string) => root.querySelector<HTMLButtonElement>(`[data-item="${id}"] [data-testid=item-photo]`)!;
const image = (root: HTMLElement, id: string) => square(root, id).querySelector("img")?.getAttribute("src") ?? "";
const inWindow = (name: string) => document.querySelector<HTMLElement>(`[role=dialog] [data-testid=${name}]`);
const said = (id: string) => store.draft.details?.rows?.[id];
const pick = async (input: HTMLInputElement): Promise<void> => {
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "p.png")] });
  input.dispatchEvent(new Event("change"));
  await settle();
};
const save = async (): Promise<SavedQuote> => { const q = await saveQuote(); if (!q) throw new Error("not saved"); return q; };
const onSheet = (q: SavedQuote, id: string) => sheetFor(q)!.rows.find((r) => r.key === id)!.photo;

describe("the pieces it shows", () => {
  test("a loose part is one piece; a product, all of its parts, each from its plate and in its colour", () => {
    const [sides, , lamp] = store.plates;
    expect(takes(SIDE)).toEqual([{ shape: "sides", part: "51de00000001", units: 1, color: sides!.slots[0]!.color }]);
    expect(takes(LAMP).map((x) => [x.shape, x.units])).toEqual([["lamp", 1], ["lamp", 2], ["lamp", 1], ["lamp", 4]]);
    expect(new Set(takes(LAMP).map((x) => x.color))).toEqual(new Set([lamp!.slots[0]!.color]));
  });
  test("a product missing a part, or one from a plate with no picture, is not drawn: it would be another product", () => {
    store.plates = store.plates.map((p) => (p.index === 0 ? { ...p, shape: null } : p));
    patchDraft({ rows: [{ id: "prod:x", kind: "product", name: "Box", quantity: 1, of: [{ key: "51de00000001", name: "Side", units: 2 }, { key: "ba5e00000001", name: "Base", units: 1 }] } as never] });
    expect(quoteItems.value.rows.some((r) => r.id === "prod:x")).toBe(true);
    expect(takes("prod:x")).toEqual([]);
    setPlateControl(2, { include: false });
    expect(takes(LAMP)).toEqual([]);
  });
  test("one that takes more pieces than the plate has shows them all", () => {
    const n = store.plates[1]!.parts![0]!.pieces + 3;
    patchDraft({ rows: [{ id: "prod:x", kind: "product", name: "Pile", quantity: 1, of: [{ key: "ba5e00000001", name: "Base", units: n }] } as never] });
    expect(takes("prod:x")).toEqual([expect.objectContaining({ shape: "bases", units: n })]);
  });
  test("a whole plate stays as it lies; some of its pieces are put together; too much to draw is no picture", async () => {
    const asked: number[] = [];
    const draw = async (list: Take[]): Promise<string> => { const s = await piecesImage(list); asked.push(painted.length); return s; };
    const all = takes(LAMP), one = await draw(all);
    expect(one).toMatch(/^data:image\/png/);
    expect(await draw(all)).toBe(one);
    expect(asked[1]).toBe(asked[0]); // remembered, not drawn again
    expect(await draw(all.slice(0, 1))).not.toBe(one);
    expect(await draw(all.map((x) => ({ ...x, color: "#123456" })))).not.toBe(one);
    expect(await draw([{ ...all[0]!, units: 200_000 }])).toBe("");
    expect(await draw([{ ...all[0]!, part: "gone" }])).toBe("");
    expect(sampleShape("lamp")!.items.every((x) => all.some((y) => y.part === x.part))).toBe(true);
  });
});

describe("in the calculator", () => {
  test("every row starts with its drawing; a photo takes its place, and taking that off brings the drawing back", async () => {
    const root = show(QuoteItems);
    await vi.waitFor(() => expect(image(root, SIDE) && image(root, LAMP)).toBeTruthy());
    const drawing = image(root, LAMP);
    expect(drawing).not.toBe(image(root, SIDE));
    expect(store.draft.details).toBeUndefined(); // nothing of the user's to save
    square(root, LAMP).click(); await settle();
    expect(document.querySelector("[role=dialog]")!.textContent).toContain(t("photo.drawing"));
    await pick(root.querySelector<HTMLInputElement>(`[data-item="${LAMP}"] [data-testid=item-photo-file]`)!);
    expect(image(root, LAMP)).toBe(PNG);
    expect(inWindow("photo-remove")).toBeNull();
    inWindow("photo-drawing")!.click(); await settle();
    expect(image(root, LAMP)).toBe(drawing);
    expect(inWindow("photo-full")!.getAttribute("src")).toBe(drawing); // the window stays, to see it
    toastList.list[toastList.list.length - 1]!.action!.run(); await nextTick();
    expect(image(root, LAMP)).toBe(PNG);
  });
  test("a row can be left with no picture, and take its drawing again", async () => {
    const root = show(QuoteItems);
    await vi.waitFor(() => expect(image(root, SIDE)).toBeTruthy());
    const drawing = image(root, SIDE);
    square(root, SIDE).click(); await settle();
    inWindow("photo-remove")!.click(); await settle();
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(image(root, SIDE)).toBe("");
    expect(said(SIDE)).toEqual({ noPhoto: true });
    square(root, SIDE).click(); await settle(); // not straight to a file: the drawing is one of the choices
    expect(document.querySelector("[role=dialog]")!.textContent).toContain(t("photo.none"));
    inWindow("photo-drawing")!.click(); await settle();
    expect(image(root, SIDE)).toBe(drawing);
    expect(said(SIDE)).toBeUndefined();
  });
});

describe("the parts of a product", () => {
  const FOOT = "1a0000000001", ID = `part:${FOOT}`;
  const ofPart = (root: HTMLElement) => root.querySelector<HTMLElement>(`[data-item="${LAMP}"] [data-part="${FOOT}"]`)!;
  const shown = (root: HTMLElement) => ofPart(root).querySelector("[data-testid=item-photo] img")?.getAttribute("src") ?? "";
  const opened = async (): Promise<HTMLElement> => {
    const root = show(QuoteItems);
    root.querySelector<HTMLElement>(`[data-item="${LAMP}"] [data-testid=item-toggle]`)!.click(); await nextTick();
    return root;
  };
  test("each has its own picture, one piece of it, and a photo of its own that it keeps when sold loose too", async () => {
    const root = await opened();
    await vi.waitFor(() => expect([...root.querySelectorAll("[data-part] [data-testid=item-photo] img")]).toHaveLength(4));
    expect(shown(root)).toBe(await piecesImage([{ ...takes(LAMP)[0]!, units: 1 }]));
    await pick(ofPart(root).querySelector<HTMLInputElement>("[data-testid=item-photo-file]")!);
    expect(shown(root)).toBe(PNG);
    expect(image(root, LAMP)).not.toBe(PNG);
    ofPart(root).querySelector<HTMLElement>("[data-testid=item-photo]")!.click(); await settle();
    expect(document.querySelector("[role=dialog]")!.textContent).toContain(t("photo.part")); // the customer does not see it
    inWindow("photo-done")!.click(); await settle();
    ofPart(root).querySelector<HTMLElement>("[data-testid=item-also-loose]")!.click(); await nextTick();
    expect(image(root, ID)).toBe(PNG);
  });
  test("they are saved with the quote, and its sheet shows only the product", async () => {
    const root = await opened();
    await vi.waitFor(() => expect(shown(root)).toBeTruthy());
    const drawing = shown(root), q = await save();
    expect(isDirty()).toBe(false);
    expect(sheetFor(q)!.rows.map((r) => r.key)).not.toContain(ID);
    expect(exportText(q, "html")!.text).not.toContain(drawing);
    store.plates = [];
    resetDraft(); await nextTick(); forgetFiles(); openQuote(q.id); await settle();
    await vi.waitFor(() => expect(shown(root)).toBe(drawing));
    expect(isDirty()).toBe(false);
  });
});

describe("saved with the quote", () => {
  test("the sheet and the file show the drawings, and it opens with them when OrcaSlicer has other plates", async () => {
    const root = show(QuoteItems);
    await vi.waitFor(() => expect(image(root, LAMP)).toBeTruthy());
    const drawing = image(root, LAMP), q = await save();
    expect(isDirty()).toBe(false);
    expect(JSON.stringify(q)).not.toContain("base64");
    expect(onSheet(q, LAMP)).toBe(drawing);
    expect(exportText(q, "html")!.text).toContain(drawing);
    const ids = q.details!.rows!;
    expect((await save()).details!.rows).toEqual(ids); // the same drawing is not written twice
    store.plates = [];
    resetDraft(); await nextTick(); forgetFiles(); openQuote(q.id); await settle();
    await vi.waitFor(() => expect(image(root, LAMP)).toBe(drawing));
    expect(isDirty()).toBe(false);
  });
  test("a photo goes over the drawing, no picture stays none, and both can go back to it on the sheet's own panel", async () => {
    const root = show(QuoteItems);
    await vi.waitFor(() => expect(image(root, LAMP) && image(root, SIDE)).toBeTruthy());
    const drawing = image(root, LAMP);
    patchDraft({ details: withPhoto(store.draft.details, SIDE, null) });
    await pick(root.querySelector<HTMLInputElement>(`[data-item="${LAMP}"] [data-testid=item-photo-file]`)!);
    const q = await save();
    expect([onSheet(q, LAMP), onSheet(q, SIDE)]).toEqual([PNG, ""]);
    store.previewQuote = q; store.preview = true;
    const sheet = show(QuotePreview); await settle();
    const pictures = () => [...sheet.querySelectorAll<HTMLImageElement>(".qd-thumb")].map((x) => x.getAttribute("src"));
    const press = async (key: string): Promise<void> => { [...sheet.querySelectorAll("button")].find((b) => b.textContent!.trim() === t(key))!.click(); await nextTick(); };
    const first = pictures();
    expect(first).toContain(PNG);
    expect(first).not.toContain(drawing);
    await press("photo.useDrawing"); await press("photo.useDrawing");
    expect(pictures()).toContain(drawing);
    expect(pictures()).toHaveLength(first.length + 1);
    await press("details.photoRemove");
    expect(pictures()).toHaveLength(first.length);
  });
  test("a drawing that cannot be kept does not stop the save, and it is said", async () => {
    failing = "put_file";
    const q = await save();
    expect(q.details).toBeUndefined();
    expect(toastList.list.some((x) => x.title === t("photo.drawingFailed"))).toBe(true);
  });
  test("saved again after a new slice, it keeps the new drawings and forgets the old", async () => {
    const was = (await save()).details!.rows!;
    store.plates = store.plates.map((p) => (p.index === 2 ? { ...p, shape: null } : p));
    const rows = (await save()).details!.rows!;
    expect(was[LAMP]!.drawing).toMatch(/^p-/);
    expect(rows[LAMP]).toBeUndefined();
    expect(rows[SIDE]).toEqual(was[SIDE]);
  });
});

test("what a row says of its picture, as it is kept", () => {
  const P = "p-aaaaaaaa", D = "p-bbbbbbbb", row = "part:a", rows = (r: object) => ({ rows: { [row]: r } });
  expect(cleanDetails(rows({ drawing: D, noPhoto: true }))).toEqual(rows({ drawing: D, noPhoto: true }));
  expect(cleanDetails(rows({ drawing: "../x", noPhoto: "yes" }))).toEqual({});
  expect(cleanDetails(rows({ photo: P, noPhoto: true }))).toEqual(rows({ photo: P }));
  expect([{ photo: P, drawing: D }, { drawing: D }, { drawing: D, noPhoto: true as const }, {}, undefined].map(shownPhoto)).toEqual([P, D, undefined, undefined, undefined]);
  const drawn = withDrawings(rows({ label: "Hook" }), new Map([[row, D]]));
  expect(drawn).toEqual(rows({ label: "Hook", drawing: D }));
  expect(withPhoto(withPhoto(drawn, row, P), row)).toEqual(drawn);
  expect(withDrawings(withPhoto(drawn, row, null), new Map())).toEqual(rows({ label: "Hook", noPhoto: true }));
  expect(keepPhotos(drawn, withPhoto(drawn, row, null), rows({ label: "Peg", drawing: D }))).toEqual(rows({ label: "Peg", drawing: D, noPhoto: true }));
});
