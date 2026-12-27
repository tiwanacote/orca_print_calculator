// A quote by items: products made of parts from any plate and loose parts, each with its own price. Part cost = plate cost ÷ its
// pieces, only what is ordered is charged, and the rows add up to the order.
import { describe, expect, test } from "vitest";
import { itemsPrints, pieceCosts, plateShares } from "../src/engine/items";
import { CALC_VERSION, computeQuote, plateFailBp, plateRisk, type ChannelOk, type QuoteInput, type QuoteItem, type QuoteOk, type QuotePlate, type QuotePlatePart } from "../src/engine/quote";

const CH = { id: "d", name: "Direct", taxBp: 0, surchargeCents: 0, tiers: [{ minPriceCents: 0, pctBp: 0, fixedCents: 0, shippingCents: 0 }] };
const FEES = { id: "m", name: "Market", taxBp: 600, surchargeCents: 50, tiers: [{ minPriceCents: 0, pctBp: 1400, fixedCents: 600, shippingCents: 0 }, { minPriceCents: 7900, pctBp: 1100, fixedCents: 0, shippingCents: 900 }] };
const H = 3600;
/** One plate: 100 g at 110 000 per kg = 11 000, plus 10 min of labor at 6 000/h = 1 000: the plate costs 12 000. */
const plate = (index: number, parts: QuotePlatePart[], over: Partial<QuotePlate> = {}): QuotePlate =>
  ({ index, include: true, copies: 1, seconds: 6 * H, slots: [{ n: 1, key: "m", label: "PLA", gramsMg: 100_000, pricePerKgMinor: 110_000 }], parts, ...over });
/** The same with 80 g of a filament at 100 000: 8 000 + 1 000 = 9 000. */
const plate9 = (index: number, parts: QuotePlatePart[]): QuotePlate => plate(index, parts, { slots: [{ n: 1, key: "m9", label: "PETG", gramsMg: 80_000, pricePerKgMinor: 100_000 }] });
const A = (pieces: number, volume = 1000): QuotePlatePart => ({ key: "a", pieces, volume });
const B = (pieces: number, volume = 1000): QuotePlatePart => ({ key: "b", pieces, volume });
const C = (pieces: number, volume = 1000): QuotePlatePart => ({ key: "c", pieces, volume });
const loose = (key: string, quantity: number): QuoteItem => ({ id: `part:${key}`, name: key.toUpperCase(), quantity, of: [{ key, units: 1 }] });
const product = (quantity: number, of: Record<string, number>, id = "prod:p"): QuoteItem => ({ id, name: "Ordenador de escritorio", quantity, of: Object.entries(of).map(([key, units]) => ({ key, units })) });
const input = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  calc: CALC_VERSION, mode: "items", plates: [plate(0, [A(12)])], items: [loose("a", 50)], quantity: 1, unitsPerSet: 1,
  costs: { machine: { wattsW10: 0, acquisitionCents: 0, lifetimeHours: 0 }, kwhE4: 0, failure: { bp: 0, mode: "expected_waste", includesMachine: false }, depreciationEnabled: false, maintenancePerHourCents: 0, labor: { perHourCents: 6_000, minutes: 10 }, fixedCostPerPrintHourCents: 0 },
  setup: { ratePerHourMinor: 0, minutes: 0 }, extras: [], shipping: { mode: "customer", minor: 0 }, channels: [CH], targetMarginBp: 0, targetMarkupBp: 5000, discountTiers: [], pretty: "none", minOrderMinor: 0,
  ...over,
});
/** Costs that do not divide evenly, so rounding shows. */
const real = (over: Partial<QuoteInput> = {}): QuoteInput => input({
  channels: [CH, FEES],
  costs: { machine: { wattsW10: 1_300, acquisitionCents: 345_000, lifetimeHours: 4_000 }, kwhE4: 9_500, failure: { bp: 500, mode: "expected_waste", includesMachine: true }, depreciationEnabled: true, maintenancePerHourCents: 33, labor: { perHourCents: 2_511, minutes: 7 }, fixedCostPerPrintHourCents: 11 },
  extras: [{ key: "box", label: "Box", unitMinor: 37, qtyE3: 1000, per: "piece" }, { key: "glue", label: "Glue", unitMinor: 91, qtyE3: 500, per: "plate" }], ...over,
});
const ok = (i: QuoteInput): QuoteOk => { const r = computeQuote(i); if (!r.ok) throw new Error(JSON.stringify(r.problems)); return r; };
const ch = (r: { channels: QuoteOk["channels"] }, k = 0): ChannelOk => { const c = r.channels[k]!; if (!c.ok) throw new Error(c.problem); return c; };
const total = (v: readonly number[]) => v.reduce((s, x) => s + x, 0);

describe("case 1: one plate holds every piece of one product", () => {
  const whole = (parts: QuotePlatePart[]): QuoteInput => input({ plates: [plate(0, parts)], items: [product(1, Object.fromEntries(parts.map((p) => [p.key, p.pieces])))] });
  test("a product that takes the whole plate costs exactly the plate, whatever the volumes", () => {
    for (const parts of [[A(1, 1), B(3, 7), C(999, 123_456_789)], [A(5), B(1), C(1, 0)], [A(7, 333), B(11, 777), C(13, 991)]]) {
      const r = ok(whole(parts)), row = r.items![0]!;
      expect([row.unitCost, row.orderCost, r.orderCost]).toEqual([12_000, 12_000, 12_000]);
      expect(total(row.parts.map((p) => p.share))).toBe(12_000);
      expect([row.printSeconds, ch(row).price]).toEqual([6 * H, 18_000]);
    }
  });
  test("with costs that do not divide, still the plate's own cost", () => {
    const i = { ...real(), ...whole([A(7, 333), B(11, 777), C(13, 991)]), costs: real().costs, extras: [], channels: [CH, FEES] }, r = ok(i);
    expect(r.items![0]!.unitCost).toBe(r.plates[0]!.unitMinor);
    expect(ok({ ...i, items: [{ ...i.items![0]!, quantity: 7 }] }).items![0]!.unitCost).toBe(r.items![0]!.unitCost);
  });
});

describe("case 2: a product whose parts are on different plates", () => {
  const i = input({ plates: [plate(0, [A(12)]), plate9(1, [B(6)])], items: [product(10, { a: 2, b: 1 })] });
  test("2 sides at 1 000 and 1 base at 1 500 cost 3 500, sell at 5 250 and 10 of them at 52 500", () => {
    const r = ok(i), row = r.items![0]!, c = ch(row);
    expect(row.parts).toEqual([
      { key: "a", units: 2, share: 2_000, cost: 1_000, perRun: 12, plates: [0], mixed: false, byCount: false },
      { key: "b", units: 1, share: 1_500, cost: 1_500, perRun: 6, plates: [1], mixed: false, byCount: false },
    ]);
    expect([row.name, row.unitCost, row.otherCost, row.orderCost]).toEqual(["Ordenador de escritorio", 3_500, 0, 35_000]);
    expect([c.price, c.profit, c.orderTotal, c.orderProfit]).toEqual([5_250, 1_750, 52_500, 17_500]);
    expect([ch(r).orderTotal, ch(r).orderProfit, r.orderCost]).toEqual([52_500, 17_500, 35_000]);
  });
  test("no lost pieces: a last plate printed half full counts as half a plate", () => {
    expect([...itemsPrints(i)].map(([k, n]) => [k, +n.toFixed(6)])).toEqual([[0, 1.666667], [1, 1.666667]]);
    expect(ok({ ...i, items: [product(1, { a: 2, b: 1 })] }).orderCost).toBe(3_500);
  });
  test("markup and rounding are applied once, on the product", () => {
    const c = ch(ok({ ...i, items: [product(1, { a: 1, b: 1 })], pretty: "round", targetMarkupBp: 3_333 }).items![0]!);
    expect(c.price).toBe(ch(ok(input({ items: [loose("a", 1)], plates: [plate(0, [A(1)], { slots: [{ n: 1, key: "m", label: "PLA", gramsMg: 1_000, pricePerKgMinor: 1_500_000 }] })], pretty: "round", targetMarkupBp: 3_333 })).items![0]!).price);
  });
  test("the cost of each part is known before any row takes it", () => {
    expect([...pieceCosts({ ...i, items: [] })].map(([k, c]) => [k, c.cost])).toEqual([["a", 1_000], ["b", 1_500]]);
  });
});

describe("a loose part, 12 per plate, 50 ordered", () => {
  test("the unit price comes from one plate and the order from the pieces ordered", () => {
    const r = ok(input()), row = r.items![0]!, c = ch(row);
    expect([row.name, row.parts[0]!.perRun, row.unitCost, row.printSeconds]).toEqual(["A", 12, 1_000, 25 * H]);
    expect([c.price, c.profit, c.orderTotal, c.orderProfit]).toEqual([1_500, 500, 75_000, 25_000]);
    const order = ch(r);
    expect([order.price, order.orderTotal, order.orderProfit, order.profitPerPrintHour, order.markupBp]).toEqual([75_000, 75_000, 25_000, 1_000, 5_000]);
    expect([r.sparePieces, r.spareCost]).toEqual([0, 0]);
  });
  test("the unit price is the same for 1, 12 or 5000 pieces", () => {
    for (const make of [input, real]) {
      const prices = [1, 12, 50, 5000].map((q) => ok(make({ items: [loose("a", q)] })).items![0]!.channels.map((c) => c.ok && c.price));
      expect(new Set(prices.map((p) => JSON.stringify(p))).size).toBe(1);
    }
  });
  test("a part on several plates costs their average", () => {
    const [row] = ok(input({ plates: [plate(0, [A(12)]), plate9(1, [A(9)])], items: [loose("a", 21)] })).items!;
    expect([row!.orderCost, row!.unitCost, row!.parts[0]!.perRun, row!.parts[0]!.plates]).toEqual([21_000, 1_000, 21, [0, 1]]);
  });
});

describe("a mixed plate", () => {
  const mixed = (over: Partial<QuoteInput> = {}) => input({ plates: [plate(0, [A(4, 3000), B(2, 6000)])], items: [loose("a", 4), loose("b", 2)], ...over });
  test("its cost is split by volume and then by the pieces of each part", () => {
    const r = ok(mixed()), [a, b] = r.items!;
    expect([a!.unitCost, b!.unitCost]).toEqual([1_500, 3_000]); // 12 000 by volume: 6 000 each
    expect([a!.orderCost + b!.orderCost, r.orderCost, a!.printSeconds + b!.printSeconds]).toEqual([12_000, 12_000, 6 * H]);
    expect([a!.parts[0]!.mixed, a!.parts[0]!.byCount]).toEqual([true, false]);
  });
  test("with a volume missing it is split by pieces, and says so", () => {
    const [a, b] = ok(mixed({ plates: [plate(0, [A(4, 3000), B(2, 0)])] })).items!;
    expect([a!.parts[0]!.byCount, b!.parts[0]!.byCount, a!.unitCost, b!.unitCost]).toEqual([true, true, 2_000, 2_000]);
  });
  test("a part can be in a product and also be sold loose: both together cost the plate", () => {
    const r = ok(mixed({ items: [product(2, { a: 1, b: 1 }), loose("a", 2)] }));
    expect(r.items!.map((x) => [x.unitCost, x.orderCost])).toEqual([[4_500, 9_000], [1_500, 3_000]]);
    expect(r.orderCost).toBe(12_000);
  });
  test("what no row takes is not charged", () => {
    const r = ok(mixed({ plates: [plate(0, [A(4, 3000), B(2, 6000)]), plate9(1, [C(3)])], items: [loose("a", 4)] }));
    expect([r.orderCost, r.materials.map((x) => x.key), r.plates.map((p) => p.include)]).toEqual([6_000, ["m"], [true, false]]);
  });
  test("shares of a plate always add up, however uneven", () => {
    expect(total(plateShares({ parts: [A(1, 1), B(3, 7), C(999, 123_456_789)] }).shares)).toBe(1_000_000);
  });
});

describe("extras", () => {
  const two = (item?: string) => input({ plates: [plate(0, [A(12)]), plate9(1, [B(6)])], items: [product(10, { a: 2, b: 1 }), loose("b", 4)], extras: [{ key: "bag", label: "Bag", unitMinor: 100, qtyE3: 2000, per: "piece", ...(item ? { item } : {}) }] });
  test("each piece: per unit sold of every row, not per part inside a product", () => {
    const r = ok(two());
    expect(r.items!.map((x) => [x.unitCost, x.otherCost])).toEqual([[3_700, 200], [1_700, 200]]);
    expect(r.lines.find((l) => l.id === "extras")!.perOrder).toBe(14 * 200);
  });
  test("or only of the row it was given to", () => {
    expect(ok(two("prod:p")).items!.map((x) => x.unitCost)).toEqual([3_700, 1_500]);
    expect(ok(two("part:b")).items!.map((x) => x.unitCost)).toEqual([3_500, 1_700]);
    expect(ok(two("part:gone")).items!.map((x) => x.unitCost)).toEqual([3_500, 1_500]); // the page flags it (state/items.ts lostExtras)
  });
  test("each one a unit pays for is told apart, with the order's own costs", () => {
    const i = two("prod:p"), r = ok({ ...i, extras: [...i.extras, { key: "nut", label: "Nut", unitMinor: 30, qtyE3: 1000, per: "piece" }, { key: "box", label: "Box", unitMinor: 700, qtyE3: 1000, per: "order" }], setup: { ratePerHourMinor: 4_100, minutes: 60 }, shipping: { mode: "absorbed", minor: 4_100 } });
    const [p, b] = r.items!;
    expect(p!.others.map((o) => [o.key ?? o.id, o.id])).toEqual([["bag", "extras"], ["nut", "extras"], ["setup", "setup"], ["box", "orderExtras"], ["shipping", "shipping"]]);
    expect(b!.others.map((o) => o.key ?? o.id)).toEqual(["nut", "setup", "box", "shipping"]);
    expect(p!.others.slice(0, 2).map((o) => o.share)).toEqual([200, 30]);
    for (const x of r.items!) expect(total(x.others.map((o) => o.share))).toBe(x.otherCost);
  });
  test("each printed plate, and once per order", () => {
    const i = two(), r = ok({ ...i, extras: [{ key: "g", label: "Glue", unitMinor: 120, qtyE3: 1000, per: "plate" }, { key: "s", label: "Box", unitMinor: 700, qtyE3: 1000, per: "order" }] });
    expect(r.lines.find((l) => l.id === "extras" || l.id === "orderExtras")).toBeTruthy();
    expect(r.orderCost).toBe(ok({ ...i, extras: [] }).orderCost + 700 + 200 + (14 * 120) / 6); // 20 sides of 12, 14 bases of 6
  });
});

describe("the rows add up to the order", () => {
  const i = real({
    plates: [plate(0, [A(12)]), plate(1, [A(3, 811), B(7, 1_234)], { seconds: 12_345 }), plate9(2, [C(5)])], items: [product(17, { a: 2, b: 1, c: 3 }), loose("a", 50), loose("b", 33)],
    setup: { ratePerHourMinor: 2_511, minutes: 45 }, extras: [...real().extras, { key: "ship", label: "Pack", unitMinor: 777, qtyE3: 1000, per: "order" }, { key: "tag", label: "Tag", unitMinor: 13, qtyE3: 1500, per: "piece", item: "prod:p" }],
    shipping: { mode: "customer", minor: 1_500 }, tax: { name: "IVA", bp: 2100, included: false, shipping: true }, pretty: "round",
  });
  test("cost, price, profit, tax and every line", () => {
    const r = ok(i);
    expect(total(r.items!.map((p) => p.orderCost))).toBe(r.orderCost);
    expect(total(r.lines.map((l) => l.perOrder))).toBe(r.orderCost);
    for (const l of r.lines) if (l.detail) expect(total(l.detail.map((d) => d.minor)), l.id).toBe(l.perOrder);
    for (const x of r.items!) expect(total(x.parts.map((p) => p.share)) + x.otherCost).toBe(x.unitCost);
    for (const x of r.items!) expect(total(x.others.map((o) => o.share))).toBe(x.otherCost);
    expect(r.items![0]!.others.map((o) => o.key ?? o.id)).toEqual([...i.extras.filter((e) => e.per === "piece").map((e) => e.key), "setup", ...i.extras.filter((e) => e.per === "order").map((e) => e.key)]);
    for (const k of [0, 1]) {
      const order = ch(r, k), rows = r.items!.map((p) => ch(p, k));
      expect(total(rows.map((c) => c.orderTotal))).toBe(order.orderTotal);
      expect(total(rows.map((c) => c.orderProfit))).toBe(order.orderProfit);
      rows.forEach((c, n) => expect(c.price * r.items![n]!.quantity).toBe(c.orderTotal));
      expect(order.salesTax).toBe(Math.round((order.orderTotal + 1_500) * 0.21));
      expect(order.grandTotal).toBe(order.orderTotal + 1_500 + order.salesTax);
      expect(order.profit).toBe(order.net - r.orderCost);
    }
  });
  test("costs of the order are charged once, whatever the number of rows", () => {
    const with45 = ok(i), without = ok({ ...i, setup: { ratePerHourMinor: 0, minutes: 0 }, extras: i.extras.filter((e) => e.per !== "order") });
    expect(with45.orderCost - without.orderCost).toBe(Math.round(2_511 * 0.75) + 777);
  });
  test("discounts go by each row's quantity; the order names one only when it is the same", () => {
    const tiers = { discountTiers: [{ minQty: 40, discountBp: 1000 }] }, two = { plates: [plate(0, [A(12)]), plate(1, [B(12)])] };
    const r = ok(input({ ...two, ...tiers, items: [loose("a", 50), loose("b", 10)] }));
    expect(r.items!.map((p) => ch(p).price)).toEqual([1_350, 1_500]);
    expect([ch(r).flags.discounted, ch(r).effectiveDiscountBp]).toEqual([false, 0]);
    expect(ch(ok(input({ ...two, ...tiers, items: [loose("a", 50), loose("b", 50)] }))).effectiveDiscountBp).toBe(1000);
  });
  test("a minimum order lifts every row and is reached by the order, not by each one", () => {
    const two = { plates: [plate(0, [A(12)]), plate(1, [B(12)])], items: [loose("a", 3), loose("b", 1)] };
    expect(ch(ok(input({ ...two, minOrderMinor: 6_000 }))).orderTotal).toBe(6_000); // already there: 4 × 1 500
    const r = ok(input({ ...two, minOrderMinor: 10_000 }));
    expect(ch(r).orderTotal).toBe(10_000);
    expect(r.items!.map((p) => ch(p).price)).toEqual([2_500, 2_500]);
    expect(ch(r).flags.minimumApplied).toBe(true);
  });
  test("large quantities of awkward plates keep the sums", () => {
    const odd = real({ plates: [997, 991, 983, 977].map((n, k) => plate(k, [{ key: `k${k}`, pieces: n, volume: 0 }], { seconds: 10_007 + k })), items: [product(1_000_000, { k0: 7, k1: 5, k2: 3, k3: 2 }), loose("k3", 999_999)] });
    const r = ok(odd);
    expect(total(r.items!.map((p) => p.orderCost))).toBe(r.orderCost);
    expect(r.items![0]!.unitCost * 1_000_000).toBeGreaterThanOrEqual(r.items![0]!.orderCost);
    expect(r.items![0]!.unitCost * 1_000_000 - r.items![0]!.orderCost).toBeLessThan(1_000_000);
  });
});

describe("labor and failures go by plate", () => {
  test("labor is paid for every plate the order uses", () => {
    const labor = (items: QuoteItem[]) => ok(input({ plates: [plate(0, [A(12)]), plate9(1, [B(6)])], items })).lines.find((l) => l.id === "labor")!.perOrder;
    expect([labor([loose("a", 12)]), labor([loose("a", 6)]), labor([product(6, { a: 2, b: 1 })])]).toEqual([1_000, 500, 2_000]);
  });
  test("before calc 9, losing a whole plate counts the pieces on it", () => {
    const lost = input({ calc: 8, plates: [plate(0, [A(10), B(2)])], items: [loose("a", 1)], costs: { ...input().costs, failure: { bp: 500, mode: "plate_waste", includesMachine: false } } });
    expect(plateRisk(lost)).toBe(plateFailBp(500, 12));
    expect(plateRisk({ ...lost, calc: CALC_VERSION })).toBe(0);
  });
});

describe("inputs that cannot be priced", () => {
  const codes = (over: Partial<QuoteInput>) => { const r = computeQuote(input(over)); return r.ok ? [] : r.problems.map((p) => `${p.code} ${p.path}`); };
  test("say what is wrong and never throw", () => {
    expect(codes({ items: [loose("a", 0)] })).toEqual(["quantity_min items.0.quantity"]);
    expect(codes({ items: [] })).toEqual(["no_items items"]);
    expect(codes({ items: undefined })).toEqual(["no_items items"]);
    expect(codes({ items: [product(1, { a: 1, gone: 2 })] })).toEqual(["part_missing items.0.of.1"]);
    expect(codes({ items: [product(1, {})] })).toEqual(["part_missing items.0.of"]);
    expect(codes({ items: [product(1, { a: 0 })] })).toEqual(["pieces_min items.0.of.0.units"]);
    expect(codes({ items: [loose("a", 1), loose("a", 2)] })).toEqual(["invalid_option items"]);
    expect(codes({ plates: [plate(0, [A(0)])] })).toEqual(["pieces_min plates.0.parts.0.pieces"]);
    expect(codes({ plates: [plate(0, [A(12)], { include: false })], items: [] })).toEqual(["no_plates plates"]);
    expect(codes({ plates: [plate(0, [A(12)]), plate(1, [B(3)], { include: false })], items: [product(1, { a: 1, b: 1 })] })).toEqual(["part_missing items.0.of.1"]);
    expect(codes({ mode: "parts" as "items" })).toEqual(["invalid_option mode"]);
    expect(codes({ items: 3 as never })).toEqual(["invalid_option items"]);
    expect(codes({ items: [{ id: "x", name: "", quantity: 1, of: null as never }] })).toEqual(["invalid_option items.0.of"]);
    expect(codes({ items: [loose("a", Number.MAX_SAFE_INTEGER)] })).toEqual(["engine_range costs"]);
  });
});
