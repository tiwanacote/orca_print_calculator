// A quote by items: each row the customer reads is a product (several parts, with how many of each it takes) or a loose part
// (one part, one unit). Every row has its own unit price, quantity, total and profit. Pure, integer minor units.
//
// A part's cost comes from the plates that print it: cost of one print of those plates / pieces of it they hold. A plate of one
// part gives it the whole plate. A mixed plate is split by volume (pieces × volume of one piece; by piece count when a volume is
// not known), because OrcaSlicer gives weight and time per plate only: different infill, walls or supports are not seen.
// A unit of a row costs the parts it takes. What it uses of one plate is added up before anything is rounded, so a product that
// takes a whole plate costs exactly that plate, however the plate was split. Only what is ordered is charged: a last plate that is
// printed half full counts as half a plate.
// Setup, per-order extras and absorbed shipping are paid once and shared by production cost. Quantity discounts go by each
// row's quantity; the minimum order, customer shipping and the customer's tax are the whole order's.
// The rows add up to the order exactly, because the order is their sum.
import { computeRunsCost, feeFor, mulDivRound, type EngineInput } from "./costs";
import { ceilDiv, engineExtras, orderLines, overflow, plateEngine, plateRow, pricingRules, safe, splitLargestRemainder } from "./quoteCosts";
import { marginBpOf, priceChannel, signedMulDiv, taxOn, type ChannelOk, type ChannelQuote, type PricingContext, type QuoteChannel } from "./quotePricing";
import type { QuoteExtra, QuoteInput, QuoteItem, QuoteLine, QuoteOk, QuotePlate } from "./quote";

/** One part on the included plates: what one piece of it costs to print, and where it comes from. */
export type PieceCost = {
  /** Production cost of one piece, rounded: for reading, never added up. */
  cost: number;
  /** Pieces one print of its plates makes, and those plates. */
  perRun: number; plates: number[];
  /** It shares a plate with another part, so its cost is a split: by volume, or by piece count (`byCount`). */
  mixed: boolean; byCount: boolean;
};
/** `share`: what these units cost in one unit of the row. The shares and the row's `otherCost` add up to its `unitCost`. */
export type ItemPartRow = PieceCost & { key: string; units: number; share: number };
/** What one unit pays that is not a part: a line of the quote (`extras`, `setup`, `orderExtras`, `shipping`) and, for an extra, its key. */
export type ItemOther = { id: string; key?: string; share: number };
export type ItemRow = {
  id: string; name: string; quantity: number; parts: ItemPartRow[];
  /** Extras and its part of the order-level costs, in one unit; and each of them, adding up to it. */
  otherCost: number; others: ItemOther[];
  /** Cost of one unit as priced, and of the whole row (order-level costs' share included). */
  unitCost: number; orderCost: number;
  /** Print time of the row's units, a mixed plate's time split like its cost. */
  printSeconds: number;
  /** Priced alone: shipping and the customer's tax are on the order, not here. */
  channels: ChannelQuote[];
};

/** Shares of a plate add up to this. */
const WHOLE = 1_000_000;
/** Finest part of a plate that is counted: a fraction with a larger denominator is rounded to it. */
const FINEST = 1_000_000_000n;
/** Most units priced together to get the cost of one (see `evenUnits`). */
const MAX_EVEN = 10_000;
type Slice = { plate: QuotePlate; share: number };
type Supply = { slices: Slice[]; perRun: number; mixed: boolean; byCount: boolean };
/** A part of one print of a plate, as `num / den`. */
type Fraction = { num: bigint; den: bigint };

const gcd = (a: bigint, b: bigint): bigint => { while (b) [a, b] = [b, a % b]; return a; };
const addFraction = (x: Fraction | undefined, y: Fraction): Fraction => {
  const num = x ? x.num * y.den + y.num * x.den : y.num, den = x ? x.den * y.den : y.den, d = gcd(num, den) || 1n;
  return { num: num / d, den: den / d };
};
const sum = (v: readonly number[]): number => v.reduce((s, x) => safe(s + x), 0);

/** Each part's share of one print of the plate, out of WHOLE. */
export function plateShares(pl: Pick<QuotePlate, "parts">): { shares: number[]; byCount: boolean } {
  const parts = pl.parts ?? [], byCount = parts.length > 1 && parts.some((p) => p.volume <= 0);
  return { shares: splitLargestRemainder(WHOLE, parts.map((p) => safe(byCount ? p.pieces : p.pieces * Math.max(1, p.volume)))), byCount };
}

/** The parts the included plates print, by key. */
function supplyOf(plates: readonly QuotePlate[]): Map<string, Supply> {
  const out = new Map<string, Supply>();
  for (const plate of plates) {
    if (!plate.include || !plate.parts?.length) continue;
    const { shares, byCount } = plateShares(plate), mixed = plate.parts.length > 1;
    plate.parts.forEach((p, k) => {
      const was = out.get(p.key) ?? { slices: [], perRun: 0, mixed: false, byCount: false };
      out.set(p.key, { slices: [...was.slices, { plate, share: shares[k]! }], perRun: safe(was.perRun + p.pieces * plate.copies), mixed: was.mixed || mixed, byCount: was.byCount || byCount });
    });
  }
  return out;
}

type Of = QuoteItem["of"];
/** What one unit made of these parts uses of each plate. */
function useOf(of: Of, supply: Map<string, Supply>): Map<QuotePlate, Fraction> {
  const out = new Map<QuotePlate, Fraction>();
  for (const { key, units } of of) {
    const s = supply.get(key);
    if (!s) continue;
    for (const { plate, share } of s.slices) {
      if (share) out.set(plate, addFraction(out.get(plate), { num: BigInt(units) * BigInt(plate.copies) * BigInt(share), den: BigInt(s.perRun) * BigInt(WHOLE) }));
    }
  }
  return out;
}
/** Fewest units that use whole prints of every plate they come from: priced together, the cost of one carries no rounding of its own. */
function evenUnits(of: Of, supply: Map<string, Supply>): number {
  let n = 1n;
  for (const { key, units } of of) {
    const per = BigInt(supply.get(key)?.perRun ?? 1), each = per / (gcd(per, BigInt(units)) || 1n);
    n = (n * each) / gcd(n, each);
    if (n > BigInt(MAX_EVEN)) return MAX_EVEN;
  }
  return Number(n);
}

type Lines = Map<string, { minor: number; detail: Map<string, number> }>;
function addLine(into: Lines, id: string, minor: number, detail: readonly { key: string; minor: number }[] = []): void {
  const line = into.get(id) ?? { minor: 0, detail: new Map<string, number>() };
  into.set(id, line);
  line.minor = safe(line.minor + minor);
  for (const d of detail) line.detail.set(d.key, (line.detail.get(d.key) ?? 0) + d.minor);
}
const totalOf = (lines: Lines): number => sum([...lines.values()].map((l) => l.minor));

type Shop = { supply: Map<string, Supply>; engines: Map<QuotePlate, EngineInput> };
const shopOf = (i: QuoteInput): Shop => {
  const supply = supplyOf(i.plates);
  return { supply, engines: new Map([...new Set([...supply.values()].flatMap((s) => s.slices.map((x) => x.plate)))].map((p) => [p, plateEngine(i, p)])) };
};

/** Production cost of `n` units made of these parts, line by line: their share of the plates, each line rounded once per plate. */
function platesCost({ supply, engines }: Shop, of: Of, n: number): Lines {
  const out: Lines = new Map();
  for (const [plate, use] of useOf(of, supply)) {
    const f = addFraction(undefined, { num: use.num * BigInt(n), den: use.den });
    const { num, den } = f.den <= FINEST ? f : { num: (2n * f.num * FINEST + f.den) / (2n * f.den), den: FINEST };
    if (num < 1n) continue; // under a billionth of a plate
    if (num > BigInt(Number.MAX_SAFE_INTEGER)) throw overflow;
    for (const l of computeRunsCost(engines.get(plate)!, Number(num), Number(den)).lines) addLine(out, l.id, l.cents, l.detail?.map((d) => ({ key: d.key, minor: d.cents })));
  }
  return out;
}
/** Extras paid for every unit sold: those of every row, and those meant for this one. */
const extrasOf = (i: Pick<QuoteInput, "extras">, id: string): QuoteExtra[] => i.extras.filter((e) => e.per === "piece" && (e.item === undefined || e.item === id));
function productionOf(i: QuoteInput, shop: Shop, item: QuoteItem, n: number): Lines {
  const out = platesCost(shop, item.of, n);
  const each = engineExtras(extrasOf(i, item.id), 0).map((e) => ({ key: e.key, minor: mulDivRound(e.unitCents, safe(e.qtyE3 * n), 1000) }));
  addLine(out, "extras", sum(each.map((d) => d.minor)), each);
  return out;
}

function pieceCost(shop: Shop, key: string, s: Supply): PieceCost {
  return { cost: mulDivRound(totalOf(platesCost(shop, [{ key, units: 1 }], s.perRun)), 1, s.perRun), perRun: s.perRun, plates: [...new Set(s.slices.map((x) => x.plate.index))], mixed: s.mixed, byCount: s.byCount };
}
/** Every part on the included plates with the cost of one piece, whether a row takes it or not. */
export function pieceCosts(i: QuoteInput): Map<string, PieceCost> {
  const shop = shopOf(i);
  return new Map([...shop.supply].map(([key, s]) => [key, pieceCost(shop, key, s)]));
}

/** Plates (by index) the quote pays for: the included ones; by items, only those that hold a part of some row. */
export function pricedPlates(i: Pick<QuoteInput, "plates" | "mode" | "items">): Set<number> {
  const wanted = new Set((i.items ?? []).flatMap((x) => x.of.map((o) => o.key)));
  return new Set(i.plates.filter((p) => p.include && (i.mode !== "items" || p.parts?.some((x) => wanted.has(x.key)))).map((p) => p.index));
}

/** What the whole order pays to print the plates: its production cost less the extras bought for every unit sold. */
export const platesOrderCost = (i: Pick<QuoteInput, "extras" | "items">, production: number): number =>
  production - sum((i.items ?? []).flatMap((x) => extrasOf(i, x.id).map((e) => mulDivRound(e.unitMinor, safe(e.qtyE3 * x.quantity), 1000))));

/** What the order prints, for stock: prints of each plate, by index (fractions: only what is ordered counts). */
export function itemsPrints(i: Pick<QuoteInput, "plates" | "items">): Map<number, number> {
  const supply = supplyOf(i.plates), prints = new Map<number, number>();
  for (const x of i.items ?? []) for (const [plate, use] of useOf(x.of, supply)) prints.set(plate.index, (prints.get(plate.index) ?? 0) + (Number(use.num) / Number(use.den)) * x.quantity);
  return prints;
}

/** The rows' prices on one channel as one order. A row the channel cannot price leaves the order without a price. */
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

/** What a channel takes from the whole order: its own fees and its tax, on every unit of every row. */
export function orderCharges(ch: QuoteChannel, rows: readonly ItemRow[]): { fees: number; tax: number } {
  const out = { fees: 0, tax: 0 };
  for (const r of rows) {
    const c = r.channels.find((x) => x.id === ch.id), f = c?.ok ? feeFor(ch, c.price) : null;
    if (!f) continue;
    out.fees += (f.pctCents + f.fixedCents + f.shippingCents) * r.quantity;
    out.tax += f.taxCents * r.quantity;
  }
  return out;
}

/** `i` was checked by computeQuote: there are rows, and every part they take is on an included plate. Throws like the engine does. */
export function computeItems(i: QuoteInput, materials: EngineInput["materials"]): QuoteOk {
  const items = i.items ?? [], shop = shopOf(i), priced = pricedPlates(i);
  const made = items.map((item) => {
    const n = evenUnits(item.of, shop.supply), order = productionOf(i, shop, item, item.quantity);
    const plates = ceilDiv(totalOf(platesCost(shop, item.of, n)), n), unit = ceilDiv(totalOf(productionOf(i, shop, item, n)), n);
    const seconds = [...useOf(item.of, shop.supply)].reduce((s, [p, use]) => s + (p.seconds * Number(use.num)) / Number(use.den), 0) * item.quantity;
    return { item, n, order, cost: totalOf(order), plates, unit, printSeconds: seconds > 0 ? Math.max(1, Math.round(seconds)) : 0 };
  });

  const fixedLines = orderLines({ ...i, quantity: 1 });
  const orderFixed = sum(fixedLines.map((l) => l.perOrder));
  const fixed = splitLargestRemainder(orderFixed, made.map((x) => x.cost));
  const rules = pricingRules(i);
  const contexts = made.map(({ item, unit, cost, printSeconds }, k): PricingContext => ({
    quantity: item.quantity, unitCostAtQuantity: safe(unit + ceilDiv(fixed[k]!, item.quantity)), orderCost: safe(cost + fixed[k]!), orderPrintSeconds: printSeconds, ...rules, minOrderMinor: 0, customerShippingMinor: 0,
  }));
  const sold = i.channels.map((ch) => {
    const alone = contexts.map((x) => priceChannel(ch, x));
    const totals = alone.map((c) => (c.ok ? c.orderTotal : 0));
    if (!alone.every((c) => c.ok) || sum(totals) >= i.minOrderMinor) return alone;
    const floors = splitLargestRemainder(i.minOrderMinor, totals); // the order is too small: every row rises by the same proportion
    return contexts.map((x, k) => priceChannel(ch, { ...x, minOrderMinor: floors[k]! }));
  });

  const orderCost = sum(contexts.map((x) => x.orderCost)), seconds = sum(made.map((x) => x.printSeconds));
  const channels = i.channels.map((ch, n) => orderChannel(i, ch, sold[n]!.map((channel, k) => ({ quantity: items[k]!.quantity, channel })), orderCost, seconds));
  const all: Lines = new Map();
  for (const x of made) for (const [id, l] of x.order) addLine(all, id, l.minor, [...l.detail].map(([key, minor]) => ({ key, minor })));
  const lines: QuoteLine[] = [...all].map(([id, l]) => ({ id, perPiece: l.minor, perOrder: l.minor, ...(l.detail.size ? { detail: [...l.detail].map(([key, minor]) => ({ key, minor })) } : {}) }));
  const production = totalOf(all);
  if (!Number.isSafeInteger(orderCost)) throw overflow;
  return {
    ok: true, materials, printSeconds: seconds, runs: 1, piecesPrinted: 1, sparePieces: 0, spareCost: 0,
    project: { lines: [...all].map(([id, l]) => ({ id: id as "filament", cents: l.minor })), unitCostCents: production, batchCostCents: production, version: 1 },
    plates: i.plates.map((p) => ({ ...plateRow(i, p), include: priced.has(p.index) })), lines: [...lines, ...fixedLines], unitCost: production, runCost: production, orderFixed, orderCost, unitCostAtQuantity: orderCost,
    channels, comparison: channels.filter((c): c is ChannelOk => c.ok).sort((a, b) => b.orderProfit - a.orderProfit),
    batchTable: [{ quantity: 1, unitCostAtQuantity: orderCost, channels }],
    items: made.map(({ item, n, order, plates, printSeconds }, k) => {
      // what each part puts into one unit: the plates' cost of the unit, split by what its parts cost apart
      const shares = splitLargestRemainder(plates, item.of.map((o) => totalOf(platesCost(shop, [o], n))));
      const { unitCostAtQuantity: unitCost, orderCost: cost } = contexts[k]!, otherCost = unitCost - plates;
      // the same for what is not a part: by what the whole row pays for each extra and each order-level cost
      const paid = splitLargestRemainder(fixed[k]!, fixedLines.map((l) => l.perOrder));
      const others = [
        ...extrasOf(i, item.id).map((e) => ({ id: "extras", key: e.key, minor: order.get("extras")?.detail.get(e.key) ?? 0 })),
        ...fixedLines.flatMap((l, j) => (l.detail ? splitLargestRemainder(paid[j]!, l.detail.map((d) => d.minor)).map((minor, x) => ({ id: l.id, key: l.detail![x]!.key, minor })) : l.perOrder > 0 ? [{ id: l.id, minor: paid[j]! }] : [])),
      ];
      const each = splitLargestRemainder(otherCost, others.map((x) => x.minor));
      return {
        id: item.id, name: item.name, quantity: item.quantity, otherCost, others: others.map(({ minor: _minor, ...x }, j) => ({ ...x, share: each[j]! })), unitCost, orderCost: cost, printSeconds, channels: sold.map((c) => c[k]!),
        parts: item.of.map((o, j) => ({ key: o.key, units: o.units, share: shares[j]!, ...pieceCost(shop, o.key, shop.supply.get(o.key)!) })),
      };
    }),
  };
}
