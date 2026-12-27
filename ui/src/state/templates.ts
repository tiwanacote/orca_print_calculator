// Sheet designs and row photos: which design a quote prints with, and the files behind the shop's own ones.
// The classic design is the page's own sheet (QuoteSheet.vue, sheetHtml); every other one is HTML drawn by template/.
import { shallowReactive } from "vue";
import { call, errorCode, type KeptKind } from "../bridge";
import classic from "../template/builtin/classic.html?raw";
import compact from "../template/builtin/compact.html?raw";
import modern from "../template/builtin/modern.html?raw";
import { newKey } from "../ids";
import { cleanDetails } from "./sheet";
import { store } from "./store";
import type { QuoteDetails, SheetTemplate } from "./types";

export const CLASSIC = "classic";
export const BUILTIN = { classic, modern, compact } as const;
export type BuiltinId = keyof typeof BUILTIN;
export const isBuiltin = (id: string): id is BuiltinId => Object.prototype.hasOwnProperty.call(BUILTIN, id);
export const MAX_TEMPLATES = 20;
export const MAX_TEMPLATE_BYTES = 1024 * 1024; // core.py KEPT_FILES

export const ownTemplates = (): SheetTemplate[] => store.settings.sheet.templates ?? [];
const exists = (id: string | undefined): id is string => !!id && (isBuiltin(id) || ownTemplates().some((x) => x.id === id));

/** Kept files read so far: text, or null for one that could not be read (gone, refused). An id never changes content. */
const files = { template: shallowReactive(new Map<string, string | null>()), photo: shallowReactive(new Map<string, string | null>()) };
const running = new Map<string, Promise<void>>();

function load(kind: KeptKind, id: string): Promise<void> {
  const key = `${kind}/${id}`;
  let job = running.get(key);
  if (!job) {
    job = call("get_file", { kind, id }).then((r) => { files[kind].set(id, typeof r?.text === "string" ? r.text : null); }, (e: unknown) => {
      console.error("get_file", kind, errorCode(e));
      files[kind].set(id, null);
    }).finally(() => { running.delete(key); });
    running.set(key, job);
  }
  return job;
}

/** Write a new file and return its id. Throws the host's error: the caller knows what the user was doing. */
export async function keepFile(kind: KeptKind, text: string): Promise<string> {
  const id = newKey(kind === "photo" ? "p-" : "t-");
  await call("put_file", { kind, id, text });
  files[kind].set(id, text);
  return id;
}
/** Bring back a file just deleted (Undo). */
export async function restoreFile(kind: KeptKind, id: string, text: string): Promise<void> {
  await call("put_file", { kind, id, text });
  files[kind].set(id, text);
}
export async function dropFile(kind: KeptKind, id: string): Promise<void> {
  await call("delete_file", { kind, id });
  files[kind].delete(id);
}

export const photoData = (id: string): string => files.photo.get(id) ?? "";
export const photoLost = (id: string): boolean => files.photo.get(id) === null;
/** HTML of a design; undefined while it loads, null when it cannot be read. */
export const templateHtml = (id: string): string | null | undefined => (isBuiltin(id) ? BUILTIN[id] : files.template.get(id));

export type Design = { id: string; /** null: the classic sheet. */ html: string | null; /** The design asked for is gone or unreadable: this one stands in. */ lost: boolean };

/** The design a quote prints with: its own choice, else the shop's, else classic. One that cannot be read gives way to the next. */
export function designOf(raw?: unknown): Design {
  const wanted = [cleanDetails(raw).templateId, store.settings.sheet.templateId];
  let lost = false;
  for (const id of wanted) {
    if (!id) continue;
    if (id === CLASSIC) return { id, html: null, lost };
    const html = exists(id) ? templateHtml(id) : null;
    if (html !== null) return { id, html: html ?? "", lost };
    lost = true;
  }
  return { id: CLASSIC, html: null, lost };
}

function missing(raw?: unknown): [KeptKind, string][] {
  const d = cleanDetails(raw);
  const templates = [...new Set([d.templateId, store.settings.sheet.templateId])].filter((id): id is string => exists(id) && !isBuiltin(id) && !files.template.has(id));
  const photos = Object.values(d.rows ?? {}).flatMap((r) => [r.photo, r.drawing]).filter((id): id is string => !!id && !files.photo.has(id));
  return [...templates.map((id): [KeptKind, string] => ["template", id]), ...[...new Set(photos)].map((id): [KeptKind, string] => ["photo", id])];
}
/** Everything the sheet of a quote needs was read (or found unreadable). Reactive. */
export const assetsReady = (details?: QuoteDetails): boolean => missing(details).length === 0;
export const loadAssets = async (details?: QuoteDetails): Promise<void> => { await Promise.all(missing(details).map(([kind, id]) => load(kind, id))); };
/** Read the photos of the rows only, for the calculator. */
export const loadPhotos = async (details?: QuoteDetails): Promise<void> => { await Promise.all(missing(details).filter(([kind]) => kind === "photo").map(([kind, id]) => load(kind, id))); };
/** Read the shop's own designs, for the gallery. */
export const loadTemplates = async (): Promise<void> => { await Promise.all(ownTemplates().filter((x) => !files.template.has(x.id)).map((x) => load("template", x.id))); };
/** Tests start from an empty page. */
export const forgetFiles = (): void => { files.template.clear(); files.photo.clear(); running.clear(); };
