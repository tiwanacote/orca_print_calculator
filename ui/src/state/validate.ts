// Shape checks for data read from disk: a hand-edited or older file must never crash a view, only lose the bad row.
import { PRETTY_MODES } from "../engine/quotePricing";
import { computeQuote, type QuoteInput, type QuoteResult } from "../engine/quote";
import type { SavedQuote } from "./types";

type Rec = Record<string, unknown>;
export const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): boolean => typeof v === "string";
const num = (v: unknown): boolean => typeof v === "number" && Number.isFinite(v);
const arr = (v: unknown): v is unknown[] => Array.isArray(v);

const optBool = (v: unknown): boolean => v === undefined || typeof v === "boolean";
const optNum = (v: unknown): boolean => v === undefined || num(v);
const CONSUMPTION = ["known", "zero", "missing"];
const PRICED_BY = ["list", "general", "manual", "preset", "spool", "filament"]; // the last two: quotes from when Spoolman gave the prices

const machine = (v: unknown): boolean => isRec(v) && nums(v.wattsW10, v.acquisitionCents, v.lifetimeHours);
const orNull = (v: unknown): boolean => v === null || str(v);

function isPlate(p: unknown): boolean {
  return isRec(p) && num(p.index) && num(p.seconds) && optBool(p.secondsKnown) && optBool(p.manual) && (p.consumption === undefined || CONSUMPTION.includes(p.consumption as string))
    && (p.machine === undefined || machine(p.machine)) && (p.printer === undefined || (isRec(p.printer) && str(p.printer.name) && [p.printer.id, p.printer.model].every(orNull)))
    && (p.server === undefined || str(p.server)) && (p.bedTemp === undefined || num(p.bedTemp)) && (p.parts === undefined || each(p.parts, (x) => str(x.key) && nums(x.pieces, x.volume) && optNum(x.full) && (x.name === undefined || str(x.name))))
    && arr(p.slots) && p.slots.every((s) => isRec(s) && num(s.n) && num(s.gramsMg) && num(s.pricePerKgMinor) && str(s.label) && str(s.key) && optBool(s.gramsKnown) && optBool(s.priceKnown)
      && (s.material == null || str(s.material)) && (s.spoolId == null || num(s.spoolId)) && optBool(s.spoolPinned)
      && (s.rate === undefined || (isRec(s.rate) && [s.rate.minor, s.rate.mg].every((n) => typeof n === "number" && Number.isSafeInteger(n) && n > 0)))
      && (s.filament === undefined || (isRec(s.filament) && strs(s.filament.key, s.filament.material, s.filament.brand, s.filament.name) && orNull(s.filament.color) && (s.filament.minor === null || num(s.filament.minor))))
      && (s.priceSource == null || PRICED_BY.includes(s.priceSource as string)));
}

const strs = (...vs: unknown[]): boolean => vs.every(str);
/** The plate snapshot drives reopening, the input drives export. Never accept two different purchase bases. */
function ratesOf(plates: unknown[]): string {
  return JSON.stringify((plates as SavedQuote["plates"]).flatMap((p) => p.slots.flatMap((s) => s.rate
    ? [[p.index, s.n, s.key, s.gramsMg, s.pricePerKgMinor, s.rate.minor, s.rate.mg]] : [])));
}
/** The same for the printer each plate is priced with. */
const machinesOf = (plates: unknown[]): string =>
  JSON.stringify((plates as SavedQuote["plates"]).flatMap(({ index, machine: m }) => (m ? [[index, m.wattsW10, m.acquisitionCents, m.lifetimeHours]] : [])));
const nums = (...vs: unknown[]): boolean => vs.every(num);
const each = (v: unknown, f: (x: Rec) => boolean): boolean => arr(v) && v.every((x) => isRec(x) && f(x));

/** Everything `computeQuote` and the reopening code read from a frozen engine input, checked for shape. */
function isEngineInput(i: Rec): boolean {
  const c = i.costs;
  if (!isRec(c) || !machine(c.machine) || !isRec(c.failure) || !isRec(c.labor)) return false;
  if (!nums(c.kwhE4, c.failure.bp, c.maintenancePerHourCents, c.labor.perHourCents, c.labor.minutes, c.fixedCostPerPrintHourCents)) return false;
  if (!str(c.failure.mode) || typeof c.failure.includesMachine !== "boolean" || typeof c.depreciationEnabled !== "boolean") return false;
  if (!isRec(i.setup) || !nums(i.setup.ratePerHourMinor, i.setup.minutes) || !isRec(i.shipping) || !str(i.shipping.mode) || !num(i.shipping.minor)) return false;
  if (!nums(i.targetMarginBp, i.minOrderMinor) || !(PRETTY_MODES as readonly unknown[]).includes(i.pretty) || (i.unitsPerSet !== undefined && !num(i.unitsPerSet)) || (i.calc !== undefined && !num(i.calc))) return false;
  if (i.items !== undefined && !each(i.items, (x) => strs(x.id, x.name) && num(x.quantity) && optNum(x.markupBp) && each(x.of, (o) => str(o.key) && num(o.units) && optNum(o.markupBp)))) return false;
  if (i.day !== undefined && !(isRec(i.day) && nums(i.day.attendedS, i.day.unattendedS, i.day.goalMinor))) return false;
  if (i.tax !== undefined && !(isRec(i.tax) && str(i.tax.name) && num(i.tax.bp) && typeof i.tax.included === "boolean" && typeof i.tax.shipping === "boolean")) return false;
  return each(i.extras, (e) => strs(e.key, e.label, e.per) && (e.item === undefined || str(e.item)) && nums(e.unitMinor, e.qtyE3))
    && each(i.discountTiers, (t) => nums(t.minQty, t.discountBp))
    && each(i.channels, (ch) => strs(ch.id, ch.name) && nums(ch.taxBp, ch.surchargeCents) && each(ch.tiers, (t) => nums(t.minPriceCents, t.pctBp, t.fixedCents, t.shippingCents)));
}

/** Keep conflicting tiers editable and intact. Only an internal draft estimate may omit all discounts. */
export function draftEstimate(input: QuoteInput): QuoteResult {
  const r = computeQuote(input);
  return !r.ok && r.problems.length && r.problems.every((p) => p.code === "duplicate_tier")
    ? computeQuote({ ...input, discountTiers: [] }) : r;
}

export function isSavedQuote(q: unknown): q is SavedQuote {
  if (!isRec(q) || !str(q.id) || !Number.isInteger(q.no) || (q.no as number) < 1 || !str(q.createdAt) || !str(q.updatedAt)) return false;
  if (!str(q.title) || !str(q.customer) || !str(q.note) || !str(q.channelId) || !optBool(q.needsReview)) return false;
  if (typeof q.currency !== "string" || !/^[A-Za-z]{3}$/.test(q.currency)) return false; // anything else makes Intl throw on every money cell
  if (!arr(q.plates) || !q.plates.every(isPlate)) return false;
  const i = q.input;
  if (!isRec(i) || !arr(i.plates) || !i.plates.every(isPlate) || !num(i.quantity) || !isEngineInput(i)) return false;
  if (ratesOf(q.plates) !== ratesOf(i.plates) || machinesOf(q.plates) !== machinesOf(i.plates)) return false;
  const s = q.summary;
  if (!(isRec(s) && str(s.channelName) && num(s.price) && num(s.grandTotal) && num(s.marginBp) && num(s.quantity))) return false;
  // A dry run is the real test: a quote the engine cannot price (or whose channel is gone) would open half-broken.
  try {
    const r = draftEstimate(i as unknown as QuoteInput);
    return r.ok && r.channels.some((c) => c.id === q.channelId && c.ok);
  } catch {
    return false;
  }
}

/** Good rows stay; anything else is returned in `bad` so it can be kept on disk and counted, never silently dropped. */
export function parseQuotes(raw: unknown): { quotes: SavedQuote[]; bad: unknown[] } {
  if (!arr(raw)) return { quotes: [], bad: [] };
  const quotes: SavedQuote[] = [], bad: unknown[] = [];
  for (const q of raw) (isSavedQuote(q) ? quotes : bad).push(q); // one check each: it runs the engine
  return { quotes, bad };
}
