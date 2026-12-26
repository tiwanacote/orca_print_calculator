// The parts of a quote: the pieces the host counted on each plate, plus the names and quantities the user typed. Pure. The count
// is OrcaSlicer's alone: it changes by adding or removing pieces there and slicing again. A plate nobody counted (a manual entry, an older host, a plate Orca could not tell) can still be quoted by
// parts: it is one part of its own, one piece until the user types more. Its edits live in the plate's own controls, so they
// follow the plate when it is renumbered; those of a counted part are kept by its key, which survives a new slice.
import type { QuotePart } from "../engine/quote";
import type { Draft, HostPlate, PartEdit, PlateControl, PlatePart, PlateSnapshot, QuoteMode } from "./types";

export const MAX_PIECES = 999;
export const PART_NAME_MAX = 120;
const OWN = /^plate:\d+$/;
/** The key of the one part a plate is when nobody counted its pieces. */
export const ownKey = (index: number): string => `plate:${index}`;
export const isOwn = (key: string): boolean => OWN.test(key);
type Plate = HostPlate | PlateSnapshot;

/** The pieces counted on a plate, or null when nobody counted them. */
export function countedParts(p: Plate): PlatePart[] | null {
  if (!p.parts?.length) return null;
  if ("slicedAt" in p) return p.parts.map((x) => ({ key: x.key, name: x.name, pieces: x.pieces, volume: x.volumeMm3 ? Math.max(1, Math.round(x.volumeMm3 * 1000)) : 0 }));
  return (p as PlateSnapshot).parts!.map((x) => (isOwn(x.key) ? { ...x, key: ownKey(p.index), name: p.name ?? "" } : x));
}

/** The parts of a plate as quoted: the counted ones; else, in parts mode, the plate as one part with the pieces typed for it. */
export function plateParts(p: Plate, ctl: PlateControl | undefined, mode: QuoteMode): PlatePart[] | null {
  const parts = countedParts(p) ?? (mode === "parts" ? [{ key: ownKey(p.index), name: p.name ?? "", pieces: 1, volume: 0 }] : null);
  return parts && parts.map((x) => (isOwn(x.key) ? { ...x, pieces: ctl?.pieces ?? x.pieces } : x));
}

/** By plates or by parts, until the user picks: by parts only when Orca's plates were counted and each holds a single part. */
export function autoMode(plates: readonly Plate[], controls: Draft["plates"]): QuoteMode {
  const sliced = plates.filter((p) => (controls[p.index]?.include ?? true) && !("slicedAt" in p ? p.source === "manual" : p.manual));
  return sliced.length > 0 && sliced.every((p) => { const c = countedParts(p); return c?.length === 1 && !isOwn(c[0]!.key); }) ? "parts" : "plate";
}

const editOf = (draft: Pick<Draft, "plates" | "parts">, index: number, key: string): PartEdit | undefined => (isOwn(key) ? draft.plates[index]?.own : draft.parts?.[key]);

/** Every part of these plates with its name and ordered quantity. Not typed yet: the pieces the included plates hold. */
export function orderedParts(plates: readonly { index: number; include: boolean; parts: readonly PlatePart[] }[], draft: Pick<Draft, "plates" | "parts">): QuotePart[] {
  const rows = new Map<string, { index: number; name: string; on: number; off: number }>();
  for (const p of plates) for (const x of p.parts) {
    const row = rows.get(x.key) ?? { index: p.index, name: x.name, on: 0, off: 0 };
    rows.set(x.key, p.include ? { ...row, on: row.on + x.pieces } : { ...row, off: row.off + x.pieces });
  }
  return [...rows].map(([key, r]) => {
    const edit = editOf(draft, r.index, key);
    return { key, name: edit?.name ?? r.name, quantity: edit?.quantity ?? Math.max(1, r.on || r.off) };
  });
}

const without = <T extends object>(o: T, k: string): T => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k)) as T;
/** An empty name goes back to the detected one. */
const merged = (cur: PartEdit | undefined, patch: PartEdit): PartEdit => {
  const next = { ...cur, ...patch };
  return next.name?.trim() ? { ...next, name: next.name.trim().slice(0, PART_NAME_MAX) } : without(next, "name");
};

/** A part's typed name or quantity. */
export function editPart(draft: Draft, key: string, patch: PartEdit): Draft {
  if (!isOwn(key)) return { ...draft, parts: { ...draft.parts, [key]: merged(draft.parts?.[key], patch) } };
  const index = Number(key.slice(6)), ctl = draft.plates[index] ?? { include: true, copies: 1 };
  return { ...draft, plates: { ...draft.plates, [index]: { ...ctl, own: merged(ctl.own, patch) } } };
}

/** What a saved quote's input says about its parts, as edits of a draft. */
export function editsFrom(parts: readonly QuotePart[] | undefined): Pick<Draft, "parts"> & { own: Record<number, PartEdit> } {
  const own: Record<number, PartEdit> = {}, kept: Record<string, PartEdit> = {};
  for (const { key, name, quantity } of parts ?? []) {
    if (isOwn(key)) own[Number(key.slice(6))] = { ...(name ? { name } : {}), quantity };
    else kept[key] = { ...(name ? { name } : {}), quantity };
  }
  return { own, ...(Object.keys(kept).length ? { parts: kept } : {}) };
}

/** New plates took the place of `was`: a part keeps its typed name and quantity by key, else (a resized or edited model) by the name
 *  Orca gives it; edits of parts that are gone go with them. */
export function carryParts(draft: Draft, was: readonly Plate[], now: readonly Plate[]): Pick<Draft, "parts"> {
  if (!draft.parts) return {};
  const names = (list: readonly Plate[]): Map<string, string> => new Map(list.flatMap((p) => (countedParts(p) ?? []).map((x) => [x.key, x.name] as const)));
  const old = names(was), fresh = names(now), kept: Record<string, PartEdit> = {};
  for (const [key, edit] of Object.entries(draft.parts)) {
    const to = fresh.has(key) ? key : [...fresh].find(([k, name]) => !old.has(k) && name !== "" && name === old.get(key))?.[0];
    if (to !== undefined && (to === key || !(to in draft.parts))) kept[to] = edit;
  }
  return { parts: Object.keys(kept).length ? kept : undefined };
}
