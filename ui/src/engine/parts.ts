// A quote by parts: each part has its own unit price, quantity, total and profit. Pure, integer minor units.
//
// A part's cost comes from the plates that print it: cost of one print of those plates / pieces of it they hold. A plate of one
// part gives it the whole plate. A mixed plate is split by volume (pieces × volume of one piece; by piece count when a volume is
// not known), because OrcaSlicer gives weight and time per plate only: different infill, walls or supports are not seen.
//   spares not charged: the part costs quantity / pieces per print of it, partial plates included.
//   spares "charge": whole plates. Plates that share a part are printed together, as often as the part that needs them most.
// Setup, per-order extras and absorbed shipping are paid once and shared by production cost. Quantity discounts go by each
// part's quantity; the minimum order, customer shipping and the customer's tax are the whole order's.
// The rows add up to the order exactly, because the order is their sum.
import { computeRunsCost, feeFor, mulDivRound, type EngineInput } from "./costs";
import { ceilDiv, engineExtras, orderLines, overflow, plateEngine, plateRow, pricingRules, safe, splitLargestRemainder } from "./quoteCosts";
import { marginBpOf, priceChannel, signedMulDiv, taxOn, type ChannelOk, type ChannelQuote, type PricingContext, type QuoteChannel } from "./quotePricing";
import type { QuoteInput, QuoteLine, QuoteOk, QuotePlate } from "./quote";

export type PartRow = {
  key: string; name: string; quantity: number;
  /** Pieces of it that one print of its plates makes, and those plates. */
  perRun: number; plates: number[];
  /** It shares a plate with another part, so part of its cost is a split: by volume, or by piece count (`byCount`). */
  mixed: boolean; byCount: boolean;
  /** Times its plates are printed (the last one may be partial) and the pieces left over when whole plates are charged. */
  runs: number; sparePieces: number;
  /** Cost of one piece as priced, and of the whole row (order-level costs' share included). */
  unitCost: number; orderCost: number;
  /** Print time of the row's pieces, a mixed plate's time split like its cost. */
  printSeconds: number;
  /** Priced alone: shipping and the customer's tax are on the order, not here. */
  channels: ChannelQuote[];
};

/** Shares of a plate add up to this. */
const WHOLE = 1_000_000;
type Slice = { plate: QuotePlate; pieces: number; share: number };
type Part = { key: string; name: string; quantity: number; slices: Slice[]; perRun: number; byCount: boolean };
/** How much of `part` is charged: `runs` / `of` prints of its plates, which is `pieces` pieces. */
type Charge = { runs: number; of: number; pieces: number };

/** Each part's share of one print of the plate, out of WHOLE. */
export function plateShares(pl: Pick<QuotePlate, "parts">): { shares: number[]; byCount: boolean } {
  const parts = pl.parts ?? [], byCount = parts.length > 1 && parts.some((p) => p.volume <= 0);
  return { shares: splitLargestRemainder(WHOLE, parts.map((p) => safe(byCount ? p.pieces : p.pieces * Math.max(1, p.volume)))), byCount };
}

function partsOf(i: Pick<QuoteInput, "plates" | "parts">): Part[] {
  const ordered = new Map((i.parts ?? []).map((p) => [p.key, p]));
  const out = new Map<string, Part>();
  for (const plate of i.plates) {
    if (!plate.include) continue;
    const { shares, byCount } = plateShares(plate);
    plate.parts?.forEach((p, k) => {
      const row = ordered.get(p.key);
      if (!row) return;
      const part = out.get(p.key) ?? { ...row, slices: [], perRun: 0, byCount: false };
      out.set(p.key, { ...part, slices: [...part.slices, { plate, pieces: p.pieces, share: shares[k]! }], perRun: safe(part.perRun + p.pieces * plate.copies), byCount: part.byCount || byCount });
    });
  }
  return [...out.values()];
}
const isMixed = (p: Part): boolean => p.slices.some((s) => (s.plate.parts?.length ?? 0) > 1);

/** Whole prints each part's plates need: plates that share a part go together, as often as the neediest part says. */
function wholeRuns(parts: Part[]): Map<Part, number> {
  const runs = new Map(parts.map((p) => [p, Math.ceil(p.quantity / p.perRun)]));
  for (let changed = true; changed;) {
    changed = false;
    for (const plate of new Set(parts.flatMap((p) => p.slices.map((s) => s.plate)))) {
      const on = parts.filter((p) => p.slices.some((s) => s.plate === plate));
      const most = Math.max(...on.map((p) => runs.get(p)!));
      for (const p of on) if (runs.get(p)! < most) { runs.set(p, most); changed = true; }
    }
  }
  return runs;
}
function chargesOf(i: Pick<QuoteInput, "spares">, parts: Part[]): Map<Part, Charge> {
  if (i.spares !== "charge") return new Map(parts.map((p) => [p, { runs: p.quantity, of: p.perRun, pieces: p.quantity }]));
  return new Map([...wholeRuns(parts)].map(([p, runs]) => [p, { runs, of: 1, pieces: safe(runs * p.perRun) }]));
}

/** What the order prints, for stock: prints of each plate (by index; fractions when partial plates are not charged) and pieces. */
export function partsProduction(i: Pick<QuoteInput, "plates" | "parts" | "spares">): { prints: Map<number, number>; pieces: number } {
  const prints = new Map<number, number>();
  let pieces = 0;
  for (const [p, c] of chargesOf(i, partsOf(i))) {
    pieces += c.pieces;
    for (const s of p.slices) prints.set(s.plate.index, (prints.get(s.plate.index) ?? 0) + (s.plate.copies * c.runs * s.share) / c.of / WHOLE);
  }
  return { prints, pieces };
}

type Lines = Map<string, { minor: number; detail: Map<string, number> }>;
function addLine(into: Lines, id: string, minor: number, detail: readonly { key: string; minor: number }[] = []): void {
  const line = into.get(id) ?? { minor: 0, detail: new Map<string, number>() };
  into.set(id, line);
  line.minor = safe(line.minor + minor);
  for (const d of detail) line.detail.set(d.key, (line.detail.get(d.key) ?? 0) + d.minor);
}
const totalOf = (lines: Lines): number => [...lines.values()].reduce((s, l) => safe(s + l.minor), 0);

/** Production cost of one part, line by line: its share of its plates, plus the extras each of its pieces takes. */
function productionOf(i: QuoteInput, engines: Map<QuotePlate, EngineInput>, part: Part, c: Charge): Lines {
  const out: Lines = new Map();
  for (const { plate, share } of part.slices) {
    if (!share) continue;
    const times = safe(c.runs * plate.copies);
    const cost = share === WHOLE ? computeRunsCost(engines.get(plate)!, times, c.of) : computeRunsCost(engines.get(plate)!, safe(times * share), safe(c.of * WHOLE));
    for (const l of cost.lines) addLine(out, l.id, l.cents, l.detail?.map((d) => ({ key: d.key, minor: d.cents })));
  }
  const each = engineExtras(i.extras.filter((e) => e.per === "piece"), 0).map((e) => ({ key: e.key, minor: mulDivRound(e.unitCents, safe(e.qtyE3 * c.pieces), 1000) }));
  addLine(out, "extras", each.reduce((s, d) => s + d.minor, 0), each);
  return out;
}

const sum = (v: readonly number[]): number => v.reduce((s, x) => safe(s + x), 0);

/** The parts' prices on one channel as one order. A part the channel cannot price leaves the order without a price. */
function orderChannel(i: QuoteInput, ch: QuoteChannel, rows: { quantity: number; channel: ChannelQuote }[], orderCost: number, seconds: number): ChannelQuote {
  const bad = rows.find((r) => !r.channel.ok)?.channel;
  if (bad) return { ...bad, id: ch.id, name: ch.name };
  const all = rows.map((r) => ({ q: r.quantity, c: r.channel as ChannelOk }));
  const orderTotal = sum(all.map((r) => r.c.orderTotal)), net = sum(all.map((r) => r.c.net * r.q)), orderProfit = net - orderCost;
  const shipping = i.shipping.mode === "customer" ? i.shipping.minor : 0;
  const salesTax = i.tax ? taxOn(orderTotal + (i.tax.shipping ? shipping : 0), i.tax) : 0;
  const same = (pick: (c: ChannelOk) => number): number => (all.every((r) => pick(r.c) === pick(all[0]!.c)) ? pick(all[0]!.c) : 0);
  const some = (flag: keyof ChannelOk["flags"]): boolean => all.some((r) => r.c.flags[flag]);
  const discountBp = same((c) => c.discountBp), effectiveDiscountBp = same((c) => c.effectiveDiscountBp);
  return {
    id: ch.id, name: ch.name, ok: true, price: orderTotal, fees: orderTotal - net, net, profit: orderProfit, marginBp: marginBpOf(orderProfit, orderTotal), markupBp: orderCost > 0 ? marginBpOf(orderProfit, orderCost) : null,
    breakEven: sum(all.map((r) => r.c.breakEven * r.q)), deadZones: [], discountBp, effectiveDiscountBp, orderTotal, shippingCharged: shipping, salesTax,
    grandTotal: safe(orderTotal + shipping + (i.tax?.included ? 0 : salesTax)), orderProfit,
    profitPerPrintHour: seconds > 0 ? signedMulDiv(orderProfit, 3600, seconds) : null,
    flags: {
      discounted: effectiveDiscountBp > 0, belowTarget: some("belowTarget"), belowBreakEven: some("belowBreakEven"), orderBelowBreakEven: orderProfit < 0,
      deadZoneJumped: some("deadZoneJumped"), minimumApplied: some("minimumApplied"),
    },
  };
}

/** What a channel takes from the whole order: its own fees and its tax, on every piece of every part. */
export function orderCharges(ch: QuoteChannel, rows: readonly PartRow[]): { fees: number; tax: number } {
  const out = { fees: 0, tax: 0 };
  for (const r of rows) {
    const c = r.channels.find((x) => x.id === ch.id), f = c?.ok ? feeFor(ch, c.price) : null;
    if (!f) continue;
    out.fees += (f.pctCents + f.fixedCents + f.shippingCents) * r.quantity;
    out.tax += f.taxCents * r.quantity;
  }
  return out;
}

/** `i` was checked by computeQuote: every included plate has counted pieces of ordered parts. Throws like the engine does. */
export function computeParts(i: QuoteInput, materials: EngineInput["materials"]): QuoteOk {
  const included = i.plates.filter((p) => p.include);
  const engines = new Map(included.map((p) => [p, plateEngine(i, p)]));
  const parts = partsOf(i), charges = chargesOf(i, parts);
  const made = parts.map((part) => {
    const charge = charges.get(part)!;
    const run = productionOf(i, engines, part, { runs: 1, of: 1, pieces: part.perRun });
    const order = productionOf(i, engines, part, charge);
    const seconds = part.slices.reduce((s, x) => s + (x.plate.seconds * x.plate.copies * x.share) / WHOLE, 0) * charge.runs / charge.of;
    return { part, charge, run, order, cost: totalOf(order), printSeconds: seconds > 0 ? Math.max(1, Math.round(seconds)) : 0 };
  });

  const fixedLines = orderLines({ ...i, quantity: 1 });
  const orderFixed = sum(fixedLines.map((l) => l.perOrder));
  const fixed = splitLargestRemainder(orderFixed, made.map((x) => x.cost));
  const rules = pricingRules(i);
  const contexts = made.map(({ part, run, cost, printSeconds }, k): PricingContext => {
    const q = part.quantity, orderCost = safe(cost + fixed[k]!);
    const unitCostAtQuantity = i.spares === "charge" ? ceilDiv(orderCost, q) : ceilDiv(totalOf(run), part.perRun) + ceilDiv(fixed[k]!, q);
    return { quantity: q, unitCostAtQuantity, orderCost, orderPrintSeconds: printSeconds, ...rules, minOrderMinor: 0, customerShippingMinor: 0 };
  });
  const priced = i.channels.map((ch) => {
    const alone = contexts.map((x) => priceChannel(ch, x));
    const totals = alone.map((c) => (c.ok ? c.orderTotal : 0));
    if (!alone.every((c) => c.ok) || sum(totals) >= i.minOrderMinor) return alone;
    const floors = splitLargestRemainder(i.minOrderMinor, totals); // the order is too small: every part rises by the same proportion
    return contexts.map((x, k) => priceChannel(ch, { ...x, minOrderMinor: floors[k]! }));
  });

  const orderCost = sum(contexts.map((x) => x.orderCost)), seconds = sum(made.map((x) => x.printSeconds));
  const channels = i.channels.map((ch, n) => orderChannel(i, ch, priced[n]!.map((channel, k) => ({ quantity: parts[k]!.quantity, channel })), orderCost, seconds));
  const merge = (pick: (x: (typeof made)[number]) => Lines): Lines => {
    const all: Lines = new Map();
    for (const x of made) for (const [id, l] of pick(x)) addLine(all, id, l.minor, [...l.detail].map(([key, minor]) => ({ key, minor })));
    return all;
  };
  const lines: QuoteLine[] = [...merge((x) => x.order)].map(([id, l]) => ({ id, perPiece: l.minor, perOrder: l.minor, ...(l.detail.size ? { detail: [...l.detail].map(([key, minor]) => ({ key, minor })) } : {}) }));
  const run = merge((x) => x.run), runCost = totalOf(run);
  if (!Number.isSafeInteger(orderCost)) throw overflow;
  return {
    ok: true, materials, printSeconds: included.reduce((s, p) => s + p.seconds * p.copies, 0), runs: 1, piecesPrinted: 1, sparePieces: 0, spareCost: 0, channelsWithSpares: [],
    project: { lines: [...run].map(([id, l]) => ({ id: id as "filament", cents: l.minor })), unitCostCents: runCost, batchCostCents: runCost, version: 1 },
    plates: i.plates.map((p) => plateRow(i, p)), lines: [...lines, ...fixedLines], unitCost: runCost, runCost, orderFixed, orderCost, unitCostAtQuantity: orderCost,
    channels, comparison: channels.filter((c): c is ChannelOk => c.ok).sort((a, b) => b.orderProfit - a.orderProfit),
    batchTable: [{ quantity: 1, unitCostAtQuantity: orderCost, channels }],
    parts: made.map(({ part, charge, printSeconds }, k) => ({
      key: part.key, name: part.name, quantity: part.quantity, perRun: part.perRun, plates: [...new Set(part.slices.map((s) => s.plate.index))],
      mixed: isMixed(part), byCount: part.byCount, runs: Math.ceil(charge.runs / charge.of), sparePieces: charge.pieces - part.quantity,
      unitCost: contexts[k]!.unitCostAtQuantity, orderCost: contexts[k]!.orderCost, printSeconds, channels: priced.map((c) => c[k]!),
    })),
  };
}
