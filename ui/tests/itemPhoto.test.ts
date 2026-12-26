// The photo of a row of the Quote table: added, changed and taken off there, saved with the quote and printed on the customer's sheet.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { nextTick, type App } from "vue";
import QuoteItems from "../src/components/price/QuoteItems.vue";
import { clearToasts, toastList } from "@orca-plugins/ui-foundation/src/components/toast";
import { t } from "../src/i18n";
import { createMockHost } from "../src/mock/host";
import { sheetFor } from "../src/quoteFlow";
import { hasUnsavedWork, isDirty } from "../src/state/dirty";
import { openQuote, saveQuote } from "../src/state/quotes";
import { resetDraft, setRowPhoto, store } from "../src/state/store";
import { forgetFiles, loadAssets, photoData } from "../src/state/templates";
import type { SavedQuote } from "../src/state/types";
import { en, load, mount } from "./priceKit";
import { settle } from "./pv";

const PNG = "data:image/png;base64,iVBORw0KGgo=", OTHER = "data:image/jpeg;base64,/9j/4AAQ";
const photo = vi.hoisted(() => ({ result: {} as { ok: boolean; logo?: string; error?: string } }));
vi.mock("../src/logoFile", async (orig) => ({ ...(await orig<typeof import("../src/logoFile")>()), photoFromFile: () => Promise.resolve(photo.result) }));

const SIDE = "part:51de00000001", LAMP = "prod:1a0000000001";
let app: App | null = null, root: HTMLElement;
beforeEach(() => {
  en(); clearToasts(); forgetFiles(); window.orca = createMockHost("ok"); load("products");
  photo.result = { ok: true, logo: PNG };
  ({ app, root } = mount(QuoteItems));
});
afterEach(() => { app?.unmount(); root.remove(); delete window.orca; document.body.innerHTML = ""; });

const cell = (id: string) => root.querySelector<HTMLElement>(`[data-item="${id}"] td.ph`)!;
const square = (id: string) => cell(id).querySelector<HTMLButtonElement>("[data-testid=item-photo]")!;
const pick = async (id: string): Promise<void> => {
  const input = cell(id).querySelector<HTMLInputElement>("[data-testid=item-photo-file]")!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["x"], "p.png")] });
  input.dispatchEvent(new Event("change"));
  await settle();
};
const inWindow = <T extends HTMLElement>(name: string) => document.querySelector<T>(`[role=dialog] [data-testid=${name}]`);
const idOf = (id: string) => store.draft.details?.rows?.[id]?.photo;
const save = async (): Promise<SavedQuote> => { const q = await saveQuote(); if (!q) throw new Error("not saved"); return q; };

test("with no photo the square asks for a file; once picked it shows there, and only its id is in the quote", async () => {
  const asked = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  expect(square(LAMP).getAttribute("aria-label")).toBe("Add a photo of Product 1");
  expect(square(LAMP).querySelector("img")).toBeNull();
  square(LAMP).click(); await nextTick();
  expect(asked).toHaveBeenCalledTimes(1);
  expect(document.querySelector("[role=dialog]")).toBeNull();
  await pick(LAMP);
  expect(square(LAMP).querySelector("img")!.getAttribute("src")).toBe(PNG);
  expect(square(LAMP).getAttribute("aria-label")).toBe("Change the photo of Product 1");
  expect(square(SIDE).querySelector("img")).toBeNull();
  expect(idOf(LAMP)).toMatch(/^p-/);
  expect(JSON.stringify(store.draft)).not.toContain("base64");
  expect(store.draft.rows!.map((r) => r.id)).toEqual([LAMP]); // the row is kept, so the photo cannot lose it
  asked.mockRestore();
});
test("a photo already there opens a window: see it, change it, take it off, and undo that", async () => {
  await pick(SIDE);
  square(SIDE).click(); await settle();
  expect(inWindow<HTMLImageElement>("photo-full")!.getAttribute("src")).toBe(PNG);
  photo.result = { ok: true, logo: OTHER };
  await pick(SIDE);
  expect(inWindow<HTMLImageElement>("photo-full")!.getAttribute("src")).toBe(OTHER);
  const now = idOf(SIDE);
  inWindow("photo-remove")!.click(); await settle();
  expect(document.querySelector("[role=dialog]")).toBeNull();
  expect(store.draft.details).toBeUndefined();
  expect(toastList.list[0]!.title).toBe("The photo of Side was removed");
  toastList.list[0]!.action!.run(); await nextTick();
  expect(idOf(SIDE)).toBe(now);
});
test("a file that is no image says so and changes nothing", async () => {
  await pick(SIDE);
  const was = idOf(SIDE);
  photo.result = { ok: false, error: "type" };
  await pick(SIDE);
  expect(toastList.list[toastList.list.length - 1]!.title).toBe(t("sheet.logoError.type"));
  expect(idOf(SIDE)).toBe(was);
});
test("it is unsaved work, is saved with the quote, comes back on opening it, and prints on the customer's sheet", async () => {
  resetDraft(); await nextTick();
  expect(hasUnsavedWork()).toBe(false);
  await pick(LAMP);
  expect(hasUnsavedWork()).toBe(true);
  const q = await save();
  expect(isDirty()).toBe(false);
  const { photo: id } = q.details!.rows![LAMP]!;
  expect(sheetFor(q)!.rows.find((r) => r.key === LAMP)!.photo).toBe(PNG);
  resetDraft(); await nextTick(); forgetFiles(); openQuote(q.id); await settle();
  await vi.waitFor(() => expect(square(LAMP).querySelector("img")?.getAttribute("src")).toBe(PNG)); // read again from its file
  setRowPhoto(LAMP);
  expect(isDirty()).toBe(true);
  setRowPhoto(LAMP, id);
  expect(isDirty()).toBe(false);
  await loadAssets(q.details);
  expect(photoData(id!)).toBe(PNG);
});
test("breaking a product up takes its photo with it; Undo brings both back", async () => {
  await pick(LAMP);
  const was = idOf(LAMP);
  root.querySelector<HTMLElement>(`[data-item="${LAMP}"] [data-testid=item-drop]`)!.click(); await nextTick();
  document.querySelector<HTMLElement>("button[data-dlg=confirm]")!.click(); await settle();
  expect(idOf(LAMP)).toBeUndefined();
  toastList.list[0]!.action!.run(); await nextTick();
  expect(idOf(LAMP)).toBe(was);
  expect(square(LAMP).querySelector("img")).not.toBeNull();
});
test("a photo whose file cannot be read says so in its window", async () => {
  setRowPhoto(SIDE, "p-gone1234"); await settle();
  expect(square(SIDE).querySelector("img")).toBeNull();
  square(SIDE).click(); await settle();
  expect(document.querySelector("[role=dialog]")!.textContent).toContain(t("details.photoLost"));
});
