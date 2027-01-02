// The shop's own filaments (Settings › Costs) and what a kg of each slot costs (docs/ux.md §5.2). Pure: no Vue, no store.
// OrcaSlicer says the preset and the color of a slot, never the spool that is on it: that is chosen once by hand and remembered.
import { materialRate, minorPerKg } from "../engine/costs";
import { COMMON_BRANDS, COMMON_MATERIALS } from "./filamentLists";
import type { Draft, Filament, HostSlot, PlateSnapshot, Settings, SlotMatchView, SlotSource } from "./types";

type SnapshotSlot = PlateSnapshot["slots"][number];
/** Where a slot's filament is looked up: what this quote says of it, then what the shop does. */
export type FilamentChoices = { settings: Pick<Settings, "filaments" | "filamentPicks">; draft: Pick<Draft, "filaments" | "filamentPicks"> };

// Own-property checks only: a "__proto__" preset in a file is data, never a lookup into Object.prototype.
const own = <T>(rec: Readonly<Record<string, T>> | undefined, key: string): T | undefined =>
  (rec && Object.prototype.hasOwnProperty.call(rec, key) ? rec[key] : undefined);
const plain = (s: string | null | undefined): string => (s ?? "").trim().toLowerCase();
const paid = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/** What a choice is kept under: the OrcaSlicer preset and its color, so every plate that loads the same takes it. null: a row with no preset. */
export const pickKey = (preset: string, color: string | null | undefined): string | null => (preset.trim() ? `${preset}|${plain(color)}` : null);

/** A filament as this quote has it: edited for the quote, else as the shop lists it. */
export const filamentByKey = ({ settings, draft }: FilamentChoices, key: string): Filament | undefined =>
  own(draft.filaments, key) ?? settings.filaments.find((f) => f.key === key);

/** The filament chosen for a slot; null is none, so the general cost prices it. One deleted from the list is none either. */
export function filamentOf(slot: Pick<HostSlot, "preset" | "color" | "filament">, from: FilamentChoices): Filament | null {
  const k = pickKey(slot.preset, slot.color);
  if (k === null) return slot.filament ? filamentByKey(from, slot.filament.key) ?? slot.filament : null;
  const key = own(from.draft.filamentPicks, k) ?? own(from.settings.filamentPicks, k); // "" in the draft: this quote takes the general cost
  return key ? filamentByKey(from, key) ?? null : null;
}

export type SlotPrice = Pick<SnapshotSlot, "key" | "pricePerKgMinor" | "rate"> & { source: SlotSource; priceSource: SlotMatchView["priceSource"]; priceKnown: boolean };
/**
 * What prices a slot, in this order: the chosen filament's own price, a price typed for it, the general cost, the cost in its
 * OrcaSlicer preset (major units per kg). A chosen filament with no price of its own takes the general cost.
 * The engine adds up the slots that share a key and needs one price for each, so the key carries the price.
 * `at`: the place of a row with no preset, whose typed price is its own.
 */
export function priceSlot(s: { preset: string; at: string }, from: { filament: Filament | null; typed?: number; general: number | null; presetCost?: number | null }, digits: number): SlotPrice {
  const { filament: f, typed, general, presetCost } = from;
  const keyed = (minor: number | string, other: string): string => (f ? `fil:${f.key}@${minor}` : other);
  const by = (own: SlotSource): SlotSource => (f ? "list" : own);
  if (paid(f?.minor)) return { key: keyed(f.minor, ""), pricePerKgMinor: f.minor, source: "list", priceSource: "list", priceKnown: true };
  if (!f && paid(typed)) return { key: s.preset.trim() ? `manual:${s.preset}` : `local:${s.at}`, pricePerKgMinor: typed, source: "manual", priceSource: "manual", priceKnown: true };
  if (paid(general)) return { key: keyed(general, `general:${s.preset}@${general}`), pricePerKgMinor: general, source: by("general"), priceSource: "general", priceKnown: true };
  const rate = paid(presetCost) ? materialRate(presetCost, 1000, digits) : null;
  // each plate carries the preset price it was sliced with: plates sliced before and after a price change are two lines, not a conflict
  if (rate) return { key: keyed(`p${presetCost}`, `preset:${s.preset}@${presetCost}`), pricePerKgMinor: minorPerKg(rate), rate, source: by("preset"), priceSource: "preset", priceKnown: true };
  return { key: keyed(0, `none:${s.preset}`), pricePerKgMinor: 0, source: by("none"), priceSource: null, priceKnown: false };
}

/** A saved quote's slot with another filament (null: the general cost). What the old one left behind goes with it. */
export function repriceSlot(s: SnapshotSlot, filament: Filament | null, general: number | null, at: string, digits: number): SnapshotSlot {
  const { rate: _r, filament: _f, filamentId: _i, spoolId: _s, spoolPinned: _p, ...rest } = s;
  return { ...rest, ...priceSlot({ preset: s.label, at }, { filament, general }, digits), ...(filament ? { filament } : {}) };
}
/** A saved plate with the general cost changed for its quote: only the slots it prices follow, and the ones nothing priced. */
export function withGeneral(p: PlateSnapshot, general: number | null, digits: number): PlateSnapshot {
  const takes = (s: SnapshotSlot): boolean => s.priceSource === "general" || (paid(general) && !(s.priceKnown ?? s.pricePerKgMinor !== 0));
  return p.slots.some(takes) ? { ...p, slots: p.slots.map((s, row) => (takes(s) ? repriceSlot(s, s.filament ?? null, general, `${p.index}:${row}`, digits) : s)) } : p;
}
/** The general cost a saved quote was priced with; undefined when none of its slots took it. */
export const generalOf = (plates: readonly PlateSnapshot[]): number | undefined =>
  plates.flatMap((p) => p.slots).find((s) => s.priceSource === "general" && s.pricePerKgMinor > 0)?.pricePerKgMinor;

/** What a quote that is open says of its filaments, for the plates it will be priced on next: the same ones, at the same prices. */
export function choicesOf(plates: readonly PlateSnapshot[], list: readonly Filament[]): Pick<Draft, "filaments" | "filamentPicks"> {
  const filaments: Record<string, Filament> = {}, filamentPicks: Record<string, string> = {};
  for (const s of plates.flatMap((p) => p.slots)) {
    const k = pickKey(s.label, s.color);
    if (k === null || (!s.filament && s.priceSource !== "general")) continue; // priced before the shop had a list: today's choices hold
    filamentPicks[k] = s.filament?.key ?? "";
    if (s.filament && !list.some((f) => equalFilament(f, s.filament!))) filaments[s.filament.key] = s.filament;
  }
  return { filaments: orNone(filaments), filamentPicks: orNone(filamentPicks) };
}
/** An empty record is none, so a draft nobody touched stays as it started. */
export const orNone = <T extends object>(rec: T): T | undefined => (Object.keys(rec).length ? rec : undefined);

const FIELDS = ["key", "material", "brand", "name", "color", "minor"] as const;
export const equalFilament = (a: Filament, b: Filament): boolean => FIELDS.every((k) => a[k] === b[k]);
/** Two rows for one product: same material, brand and commercial name; with no name, the color tells them apart. */
export const sameProduct = (a: Filament, b: Filament): boolean =>
  (["material", "brand", "name"] as const).every((k) => plain(a[k]) === plain(b[k])) && (!!plain(a.name) || plain(a.color) === plain(b.color));
/** The one other row that a typed name means, with the material and the brand typed so far; undefined while two could be it. */
export function namedLike(list: readonly Filament[], f: Filament): Filament | undefined {
  const named = !plain(f.name) ? [] : list.filter((x) => x.key !== f.key && plain(x.name) === plain(f.name) && (["material", "brand"] as const).every((k) => !plain(f[k]) || plain(f[k]) === plain(x[k])));
  return named.length === 1 ? named[0] : undefined;
}
/** As people read it: the brand and the commercial name, else the material. */
export const filamentLabel = (f: Pick<Filament, "brand" | "name" | "material">): string => [f.brand, f.name].map((x) => x.trim()).filter(Boolean).join(" ") || f.material.trim();
export const byLabel = (a: Filament, b: Filament): number => a.material.localeCompare(b.material) || filamentLabel(a).localeCompare(filamentLabel(b));

/** The values the window offers: the shop's own first, then the common ones; the names are those of that brand and material. */
export function filamentOptions(list: readonly Filament[], f: Pick<Filament, "material" | "brand">): { materials: string[]; brands: string[]; names: string[] } {
  const distinct = (xs: readonly string[]): string[] => { const seen = new Set([""]); return xs.map((x) => x.trim()).filter((x) => !seen.has(plain(x)) && !!seen.add(plain(x))); };
  const mine = (k: "material" | "brand" | "name", from = list): string[] => distinct(from.map((x) => x[k])).sort((a, b) => a.localeCompare(b));
  const fits = (k: "material" | "brand") => (x: Filament): boolean => !plain(f[k]) || plain(f[k]) === plain(x[k]);
  return { materials: distinct([...mine("material"), ...COMMON_MATERIALS]), brands: distinct([...mine("brand"), ...COMMON_BRANDS]), names: mine("name", list.filter((x) => fits("material")(x) && fits("brand")(x))) };
}

/** "#RRGGBB" -> [r, g, b], else null. */
function rgb(hex: string | null | undefined): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})/i.exec((hex ?? "").trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** RGB distance between two colors, 0..441; null when either is unknown. */
export function colorDistance(a: string | null | undefined, b: string | null | undefined): number | null {
  const x = rgb(a), y = rgb(b);
  return x && y ? Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) : null;
}
/** How well a filament fits a slot, lower is better: same material first, then the nearest color. It only orders the list to pick from. */
export const fitScore = (slot: Pick<HostSlot, "material" | "color">, f: Pick<Filament, "material" | "color">): number =>
  (plain(slot.material) && plain(slot.material) === plain(f.material) ? 0 : 1000) + (colorDistance(slot.color, f.color) ?? 500);
