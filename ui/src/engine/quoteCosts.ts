// What the quote asks of the cost engine (costs.ts), shared by the two ways to price it: row by row (items.ts) and, for
// quotes from before items, the whole project as one product (quote.ts). Pure, integer minor units.
import { computeCost, mulDivRound, type EngineInput } from "./costs";
import { markupTarget } from "../state/markup";
import type { PlateRow, Problem, QuoteCosts, QuoteExtra, QuoteInput, QuoteLine, QuotePlate } from "./quote";
import type { PricingContext } from "./quotePricing";

/**
 * 1 = per-piece rounded lines × pieces (quotes saved before versions existed), 2 = exact order cost,
 * 3 = exact order cost and markup measured on cost after channel fees and tax (1 and 2 aim for a margin on the gross price).
 */
/** Exact whole-plate waste, direct markup input and profit-preserving minimums. */
export const PRECISE_CALC = 7;
/** First version to check tier recovery through separate fee and tax rounding dips. */
export const TIER_RECOVERY_CALC = 8;
/** First version whose failure rate is a plain percentage on filament, energy, printer wear, maintenance and fixed costs. */
export const FAILURE_RATE_CALC = 9;
export const CALC_VERSION = FAILURE_RATE_CALC;
export const LEGACY_CALC = 1;
/** First version that rounds each cost line once on the whole order. */
export const EXACT_COST_CALC = 2;
/** First version whose target is markup over cost after fees and tax. */
export const MARKUP_CALC = 3;
/** First version that prices one piece (run cost / pieces per run), shows spare pieces apart and reprints failed parts only. */
export const PIECE_CALC = 4;
/**
 * First version whose failure rate is each part's chance to fail: "expected_waste" reprints the failed parts alone (rate × the
 * run's cost, the same per piece however many parts a plate holds); "plate_waste" loses the plate when any of its parts fails.
 */
export const PART_RATE_CALC = 5;
/** First version whose whole-plate failure counts the parts on one print of each plate (pieces per run ÷ its copies). */
export const PLATE_PARTS_CALC = 6;

/** Included plates' slots × copies, merged by key in first-seen order; a key must keep one price. */
export function mergeMaterials(plates: QuotePlate[]): { materials: EngineInput["materials"]; problems: Problem[] } {
  const merged = new Map<string, EngineInput["materials"][number]>();
  const problems: Problem[] = [];
  plates.forEach((pl, k) => pl.include && pl.slots.forEach((s, j) => {
    const prev = merged.get(s.key);
    if (prev && (prev.pricePerKgCents !== s.pricePerKgMinor || prev.rate?.minor !== s.rate?.minor || prev.rate?.mg !== s.rate?.mg)) {
      problems.push({ code: "material_price_conflict", path: `plates.${k}.slots.${j}.pricePerKgMinor` });
    }
    const gramsMg = (prev?.gramsMg ?? 0) + s.gramsMg * pl.copies;
    merged.set(s.key, { key: s.key, label: prev?.label ?? s.label, pricePerKgCents: s.pricePerKgMinor, rate: s.rate, gramsMg });
  }));
  return { materials: [...merged.values()], problems };
}

export const engineExtras = (extras: QuoteExtra[], plateCopies: number): EngineInput["extras"] => extras.flatMap<EngineInput["extras"][number]>((e) =>
  e.per === "piece" ? [{ key: e.key, label: e.label, unitCents: e.unitMinor, qtyE3: e.qtyE3, per: "piece" as const }]
    : e.per === "plate" ? [{ key: e.key, label: e.label, unitCents: e.unitMinor, qtyE3: e.qtyE3 * plateCopies, per: "print" as const }]
      : []);

export const isPiece = (i: QuoteInput) => (i.calc ?? LEGACY_CALC) >= PIECE_CALC;
/** Chance (bp, rounded) that a plate of `n` parts loses at least one when each fails at `bp`: 1 − (1 − p)^n. */
export function plateFailBp(bp: number, n: number): number {
  if (n > 100_000) return bp > 0 ? 10000 : 0; // even 1 bp rounds to 100% by then
  const den = 10000n ** BigInt(n);
  const ok = (BigInt(10000 - bp) ** BigInt(n)) * 10000n;
  return 10000 - Number((2n * ok + den) / (2n * den));
}
/**
 * The engine's cost inputs. Calc 4: "expected_waste" charged one part per failed run (failure / pieces per run), "plate_waste"
 * the whole plate at the entered rate. Calc 5: the rate is per part; "expected_waste" is rate × run cost, "plate_waste" charges
 * the plate at the chance that any of its parts fails (pieces per run taken as the parts on a plate).
 */
// Calc 6: a whole-plate failure loses one print of a plate. That print holds the pieces counted on it, or, when nobody counted
// them, the pieces per run ÷ its copies (rounded, at least 1).
const partsOn = (i: QuoteInput, pl: QuotePlate) => i.mode === "items" && pl.parts?.length ? pl.parts.reduce((n, p) => n + p.pieces, 0)
  : Math.max(1, Math.round((i.unitsPerSet ?? 1) / pl.copies));
/** Highest failure probability on an included plate. The old estimator stopped at 95%. */
export function plateRisk(i: QuoteInput): number {
  const calc = i.calc ?? LEGACY_CALC, f = i.costs?.failure;
  if (f?.mode !== "plate_waste" || calc < PART_RATE_CALC || calc >= FAILURE_RATE_CALC || !Number.isSafeInteger(f.bp) || f.bp <= 0) return 0;
  const parts = i.plates.reduce((n, p) => p.include ? Math.max(n, calc < PLATE_PARTS_CALC ? i.unitsPerSet ?? 1 : partsOn(i, p)) : n, 0);
  return Number.isSafeInteger(parts) && parts > 0 ? plateFailBp(Math.min(f.bp, 10000), parts) : 0;
}
/** How failures are charged from calc 9: there is nothing to choose, and the saved input says the same as what is charged. */
export const RATE_ON_COST = { mode: "markup", includesMachine: true } as const;
/** `plate`: costs for one print of that plate; none: the whole run. By items the labor minutes are for one plate, else for the run. */
export const engineCosts = (i: QuoteInput, labor = true, plate?: QuotePlate): QuoteCosts => {
  const f = i.costs.failure, n = i.unitsPerSet ?? 1, calc = i.calc ?? LEGACY_CALC;
  const machine = (i.mode === "items" && plate?.machine) || i.costs.machine;
  const costs = { ...i.costs, machine, labor: { ...i.costs.labor, minutes: labor ? i.costs.labor.minutes : 0 } };
  if (calc >= FAILURE_RATE_CALC) return { ...costs, failure: { bp: f.bp, ...RATE_ON_COST, includesFixed: true } };
  const parts = f.mode === "expected_waste" && calc === PIECE_CALC ? n : 1;
  const perPlate = f.mode === "plate_waste" && calc >= PLATE_PARTS_CALC;
  const rate = (p?: QuotePlate) => {
    if (f.mode !== "plate_waste" || calc < PART_RATE_CALC) return { bp: f.bp };
    const count = perPlate && p ? partsOn(i, p) : n;
    return calc >= PRECISE_CALC ? { bp: f.bp, plateParts: count } : { bp: plateFailBp(Math.min(f.bp, 10000), count) };
  };
  const groups = perPlate && !plate ? i.plates.filter((p) => p.include).map((p) => ({
    ...rate(p), printSeconds: p.seconds * p.copies,
    materials: p.slots.map((s) => ({ pricePerKgCents: s.pricePerKgMinor, rate: s.rate, gramsMg: s.gramsMg * p.copies })),
  })) : null;
  return {
    ...costs,
    failure: { ...rate(plate), mode: f.mode, includesMachine: f.includesMachine, ...(parts > 1 ? { partsPerPrint: parts } : {}), ...(groups ? { groups } : {}) },
  };
};

// Per-plate rows: one engine call per plate copy (one set, unitsPerPrint 1), plate-scoped extras only.
// Each row rounds its own lines, so Σ rows × copies may differ from the project total by a few minor
// units; the single project computeCost is authoritative for every price and total.
export const plateEngine = (i: QuoteInput, pl: QuotePlate, labor = true): EngineInput => ({
  ...engineCosts(i, labor, pl), printSeconds: pl.seconds, unitsPerPrint: 1, extras: engineExtras(i.extras.filter((e) => e.per === "plate"), 1), quantity: 1,
  materials: pl.slots.map((s) => ({ key: s.key, label: s.label, pricePerKgCents: s.pricePerKgMinor, rate: s.rate, gramsMg: s.gramsMg })),
});
export const plateRow = (i: QuoteInput, pl: QuotePlate): PlateRow => {
  const unitMinor = computeCost(plateEngine(i, pl, !isPiece(i) || i.mode === "items")).unitCostCents;
  const gramsMg = pl.slots.reduce((s, x) => s + x.gramsMg, 0);
  return { index: pl.index, ...(pl.name === undefined ? {} : { name: pl.name }), include: pl.include, copies: pl.copies, seconds: pl.seconds, gramsMg, unitMinor, totalMinor: unitMinor * pl.copies, pieceMinor: mulDivRound(unitMinor, pl.copies, i.unitsPerSet ?? 1) };
};

export function orderLines(i: QuoteInput): QuoteLine[] {
  const setup = mulDivRound(i.setup.ratePerHourMinor, i.setup.minutes, 60);
  const detail = i.extras.filter((e) => e.per === "order").map((e) => ({ key: e.key, minor: mulDivRound(e.unitMinor, e.qtyE3, 1000) }));
  const lines: Omit<QuoteLine, "perPiece">[] = [{ id: "setup", perOrder: setup }];
  if (detail.length) lines.push({ id: "orderExtras", perOrder: detail.reduce((s, d) => s + d.minor, 0), detail });
  if (i.shipping.mode === "absorbed" && i.shipping.minor > 0) lines.push({ id: "shipping", perOrder: i.shipping.minor });
  return lines.map((l) => ({ ...l, perPiece: mulDivRound(l.perOrder, 1, i.quantity) }));
}

/** Thrown when a total leaves the safe integers; computeQuote turns it into an "overflow" problem. */
export const overflow = new RangeError("quote overflow");
export const ceilDiv = (a: number, b: number): number => Number((BigInt(a) + BigInt(b) - 1n) / BigInt(b));
export const safe = (n: number): number => { if (!Number.isSafeInteger(n)) throw overflow; return n; };

/** The pricing rules every quantity and every row of this quote share. */
export const pricingRules = (i: QuoteInput): Pick<PricingContext, "targetMarginBp" | "targetMarkupBp" | "legacyMinimum" | "legacyRecovery" | "discountTiers" | "pretty"> => {
  const calc = i.calc ?? LEGACY_CALC;
  return {
    targetMarginBp: i.targetMarginBp, ...(calc >= MARKUP_CALC ? { targetMarkupBp: markupTarget(i) } : {}),
    legacyMinimum: calc < PRECISE_CALC, legacyRecovery: calc < TIER_RECOVERY_CALC, discountTiers: i.discountTiers, pretty: i.pretty,
  };
};

/** Split `total` across `weights` so the parts sum exactly to `total` (largest remainder; ties to the earlier index). */
export function splitLargestRemainder(total: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  const w = sum > 0 ? weights : weights.map(() => 1);
  const den = BigInt(sum > 0 ? sum : w.length);
  const exact = w.map((x) => BigInt(total) * BigInt(x));
  const base = exact.map((e) => Number(e / den));
  const order = exact.map((e, i) => ({ i, r: e % den })).sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  let left = total - base.reduce((s, x) => s + x, 0);
  const out = [...base];
  for (const { i } of order) { if (left <= 0) break; out[i] = (out[i] ?? 0) + 1; left--; }
  return out;
}

/**
 * Each line's share of one piece, so the shares add up to `unitCost` to the minor unit. A line rounded on its own can
 * leave the column a few minor units off its total (three lines of 100 over 3 pieces: 33 + 33 + 33 against a cost of 100).
 * Largest remainder: every line gets floor(perOrder / q), and the minor units still owed go one each to the lines with the
 * largest remainders (the earlier line on a tie). The lines' perOrder add up to the order cost and unitCost is its ceiling
 * over q, so there are never more units owed than lines with a remainder.
 */
export function perPieceShares(lines: QuoteLine[], q: number, unitCost: number): QuoteLine[] {
  const n = BigInt(q);
  const parts = lines.map((l, k) => ({ k, floor: Number(BigInt(l.perOrder) / n), rest: Number(BigInt(l.perOrder) % n) }));
  const owed = unitCost - parts.reduce((s, p) => s + p.floor, 0);
  const up = new Set(parts.filter((p) => p.rest > 0).sort((a, b) => b.rest - a.rest || a.k - b.k).slice(0, Math.max(0, owed)).map((p) => p.k));
  return lines.map((l, k) => ({ ...l, perPiece: parts[k]!.floor + (up.has(k) ? 1 : 0) }));
}
