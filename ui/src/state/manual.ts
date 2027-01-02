// Manual entries: a part already printed, or a custom quote, priced from a typed filament weight and print time instead of a
// sliced file. An entry is a plate like any other, with one unnamed filament slot (none at 0 g), so the same engine prices it:
// energy, wear, labor, failure, extras, fees and margin all apply. Live entries sit in store.plates beside the sliced ones and
// stay when a new slice replaces those; on an open saved quote they are edited in its snapshot (the quote becomes edited).
// The weight and the time are for `pieces` pieces of one part, whose key stays the same however the plates are numbered.
import { reactive } from "vue";
import { newKey } from "../ids";
import { shiftPlateControls } from "./defaults";
import { priceSlot } from "./filaments";
import { carryRows, MAX_PIECES } from "./items";
import type { Draft, Filament, HostPlate, PlateSnapshot } from "./types";

export type ManualEntry = { name: string; grams: number; seconds: number; material: string; priceMinor: number | null; /** "#rrggbb", or null. */ color: string | null; pieces: number;
  /** From the shop's list: it says the material, the color and the price, whatever the fields hold. */ filament?: Filament | null };
/** What prices an entry of a saved quote that has no price of its own. */
export type EntryCost = { general: number | null; digits: number };

export const MAX_GRAMS = 1_000_000; // 1 t: far above any print, below the engine's integer range
export const MAX_HOURS = 9999;
export const MAX_NAME = 120;

/** The dialog: closed, adding (index null) or editing the plate at `index`. */
export const manualDialog = reactive({ open: false, index: null as number | null });
export const openManualEntry = (index: number | null = null): void => { manualDialog.index = index; manualDialog.open = true; }; // index first: opening reads it
export const closeManualEntry = (): void => { Object.assign(manualDialog, { open: false, index: null }); };

export const isManual = (p: HostPlate | PlateSnapshot): boolean => ("slicedAt" in p ? p.source === "manual" : p.manual === true);

/** An i18n key saying what is wrong with the entry, or null. A weight or a time is needed; both may be given. */
export function manualEntryError(e: ManualEntry): string | null {
  const ok = (v: number, max: number) => Number.isFinite(v) && v >= 0 && v <= max;
  if (!ok(e.grams, MAX_GRAMS) || !ok(e.seconds, MAX_HOURS * 3600 + 59 * 60) || !Number.isInteger(e.seconds)) return "manual.invalid";
  if (!Number.isInteger(e.pieces) || e.pieces < 1 || e.pieces > MAX_PIECES) return "manual.invalid";
  if (e.color !== null && !/^#[0-9a-fA-F]{6}$/.test(e.color)) return "manual.invalid";
  if (e.priceMinor !== null && !(Number.isSafeInteger(e.priceMinor) && e.priceMinor > 0)) return "manual.invalid";
  if (e.grams === 0 && e.seconds === 0) return "manual.needSome";
  return null;
}

const nextIndex = (plates: readonly { index: number }[]): number => plates.reduce((m, p) => Math.max(m, p.index + 1), 0);
const clean = (s: string): string => s.trim().slice(0, MAX_NAME);

const partKey = (prev?: HostPlate | PlateSnapshot): string => prev?.parts?.[0]?.key ?? newKey("own");

/** What an entry says of its filament. */
const look = (e: ManualEntry): { material: string | null; color: string | null } => ({ material: clean(e.filament?.material ?? e.material) || null, color: e.filament ? e.filament.color : e.color });

/** A live plate from an entry. */
export function manualPlate(index: number, e: ManualEntry, currency: string, prev?: HostPlate): HostPlate {
  return {
    index, name: clean(e.name) || null, seconds: e.seconds, stale: false, shape: null, consumption: e.grams > 0 ? "known" : "zero",
    slicedAt: null, source: "manual", fileName: null, parts: [{ key: partKey(prev), name: clean(e.name), pieces: e.pieces, volumeMm3: null }],
    slots: e.grams > 0 ? [{
      n: 1, preset: "", grams: e.grams, costPerKg: null, notes: "", ...look(e),
      ...(e.filament ? { filament: e.filament } : e.priceMinor ? { manual: { minor: e.priceMinor, currency } } : {}),
    }] : [],
  };
}

/** The price typed for a saved entry: one that took the general cost or a filament's has none of its own. */
const snapshotPrice = (s: PlateSnapshot["slots"][number] | undefined): number | null =>
  s && !s.filament && s.priceSource !== "general" && s.priceKnown !== false && s.pricePerKgMinor > 0 ? s.pricePerKgMinor : null;

/** An entry as a saved quote's plate. An unchanged price keeps how it was priced, with its exact rate. */
export function manualSnapshot(index: number, e: ManualEntry, prev?: PlateSnapshot, { general, digits }: EntryCost = { general: null, digits: 2 }): PlateSnapshot {
  const was = prev?.slots[0];
  const keep = !!was && !e.filament && e.priceMinor !== null && snapshotPrice(was) === e.priceMinor;
  const price = keep ? { key: was.key, pricePerKgMinor: was.pricePerKgMinor, ...(was.rate ? { rate: was.rate } : {}), source: was.source, priceSource: was.priceSource,
    filamentId: was.filamentId, spoolId: was.spoolId, spoolPinned: was.spoolPinned }
    : { ...priceSlot({ preset: "", at: `${index}:0` }, { filament: e.filament ?? null, typed: e.priceMinor ?? undefined, general }, digits), ...(e.filament ? { filament: e.filament } : {}) };
  return {
    index, name: clean(e.name) || null, seconds: e.seconds, secondsKnown: true, consumption: e.grams > 0 ? "known" : "zero", manual: true,
    ...(prev?.printer ? { printer: prev.printer } : {}), ...(prev?.machine ? { machine: prev.machine } : {}),
    parts: [{ key: partKey(prev), name: clean(e.name), pieces: e.pieces, volume: 0 }],
    slots: e.grams > 0 ? [{
      n: 1, label: "", gramsMg: Math.round(e.grams * 1000), ...look(e),
      gramsKnown: true, priceKnown: true, ...JSON.parse(JSON.stringify(price)) as typeof price,
    }] : [],
  };
}

/** What the dialog shows for an existing entry. `currency`: a live typed price counts only in the currency it was typed in. */
export function entryOf(p: HostPlate | PlateSnapshot, currency: string): ManualEntry {
  const color = p.slots[0]?.color ?? null, pieces = p.parts?.[0]?.pieces ?? 1;
  if ("slicedAt" in p) {
    const s = p.slots[0];
    return { name: p.name ?? "", grams: s?.grams ?? 0, seconds: p.seconds ?? 0, material: s?.material ?? "", priceMinor: s?.manual?.currency === currency ? s.manual.minor : null, color, pieces, filament: s?.filament ?? null };
  }
  const s = p.slots[0];
  return { name: p.name ?? "", grams: s ? s.gramsMg / 1000 : 0, seconds: p.seconds, material: s?.material ?? "", priceMinor: snapshotPrice(s), color, pieces, filament: s?.filament ?? null };
}

/** A local slot key names its plate: an entry that moves to another index takes a key of its own. */
const moved = (p: PlateSnapshot, index: number): PlateSnapshot =>
  ({ ...p, index, slots: p.slots.map((s) => (s.key.startsWith("local:") ? { ...s, key: `local:${index}:${s.key.split(":")[2] ?? "0"}` } : s)) });

/** Add (index null) or replace an entry; returns its index. A saved quote that is open is edited in its snapshot. */
export function putManual(store: { plates: HostPlate[]; draft: Draft }, e: ManualEntry, index: number | null, currency: string, cost?: EntryCost): number {
  const frozen = store.draft.frozenPlates;
  if (frozen) {
    const i = index ?? nextIndex(frozen);
    const prev = frozen.find((p) => p.index === i);
    const snap = manualSnapshot(i, e, prev, cost);
    store.draft = { ...store.draft, frozenPlates: prev ? frozen.map((p) => (p.index === i ? snap : p)) : [...frozen, snap] };
    return i;
  }
  const i = index ?? nextIndex(store.plates);
  const prev = store.plates.find((p) => p.index === i);
  const plate = manualPlate(i, e, currency, prev);
  store.plates = prev ? store.plates.map((p) => (p.index === i ? plate : p)) : [...store.plates, plate];
  return i;
}

/** Remove an entry. Later plates close the gap only when all of them are entries too (sliced plates keep their numbers). */
export function dropManual(store: { plates: HostPlate[]; draft: Draft }, index: number): void {
  const frozen = store.draft.frozenPlates;
  const list: readonly (HostPlate | PlateSnapshot)[] = frozen ?? store.plates;
  const target = list.find((p) => p.index === index);
  if (!target || !isManual(target)) return;
  const later = list.filter((p) => p.index > index);
  const shift = later.every(isManual);
  const at = (p: { index: number }) => (shift && p.index > index ? p.index - 1 : p.index);
  const controls = shift ? shiftPlateControls(store.draft.plates, index) : Object.fromEntries(Object.entries(store.draft.plates).filter(([k]) => Number(k) !== index));
  if (frozen) {
    const left = frozen.filter((p) => p.index !== index).map((p) => (at(p) === p.index ? p : moved(p, at(p))));
    store.draft = { ...store.draft, plates: controls, frozenPlates: left, ...carryRows(store.draft, frozen, left) };
    return;
  }
  store.plates = store.plates.filter((p) => p.index !== index).map((p) => (at(p) === p.index ? p : { ...p, index: at(p) }));
  store.draft = { ...store.draft, plates: controls, ...carryRows(store.draft, list, store.plates) };
}

/**
 * New sliced or imported plates replace the sliced ones; the entries stay, numbered after them, with their include and copies.
 * `controls` are the draft's, already shifted for a plate the host deleted at `deleted`.
 */
export function keepManual(next: readonly HostPlate[], cur: readonly HostPlate[], controls: Draft["plates"], deleted?: number): { plates: HostPlate[]; controls: Draft["plates"] } {
  const host = next.filter((p) => p.source !== "manual");
  const entries = cur.filter((p) => p.source === "manual");
  if (!entries.length) return { plates: host.length === next.length ? next as HostPlate[] : host, controls };
  const base = nextIndex(host);
  const was = (p: HostPlate) => (deleted !== undefined && p.index > deleted ? p.index - 1 : p.index);
  const old = new Set(entries.map(was));
  const out: Draft["plates"] = Object.fromEntries(Object.entries(controls).filter(([k]) => !old.has(Number(k))));
  entries.forEach((p, k) => { const c = controls[was(p)]; if (c) out[base + k] = c; });
  return { plates: [...host, ...entries.map((p, k) => ({ ...p, index: base + k }))], controls: out };
}
