// A quote by parts: unit price from one plate, the ordered quantity typed apart, mixed plates split by volume, and the two
// rules new quotes use in either mode (spares left out unless asked for, labor paid per plate printed).
import { describe, expect, test } from "vitest";
import { partsProduction, plateShares } from "../src/engine/parts";
import { CALC_VERSION, computeQuote, plateFailBp, plateRisk, type ChannelOk, type QuoteInput, type QuoteOk, type QuotePlate, type QuotePlatePart } from "../src/engine/quote";

const CH = { id: "d", name: "Direct", taxBp: 0, surchargeCents: 0, tiers: [{ minPriceCents: 0, pctBp: 0, fixedCents: 0, shippingCents: 0 }] };
const FEES = { id: "m", name: "Market", taxBp: 600, surchargeCents: 50, tiers: [{ minPriceCents: 0, pctBp: 1400, fixedCents: 600, shippingCents: 0 }, { minPriceCents: 7900, pctBp: 1100, fixedCents: 0, shippingCents: 900 }] };
const H = 3600;
/** One plate: 100 g at 110.00/kg... in minor units 11 000, plus 10 min of labor at 6 000/h = 1 000: the plate costs 12 000. */
const plate = (index: number, parts: QuotePlatePart[], over: Partial<QuotePlate> = {}): QuotePlate =>
  ({ index, include: true, copies: 1, seconds: 6 * H, slots: [{ n: 1, key: "m", label: "PLA", gramsMg: 100_000, pricePerKgMinor: 110_000 }], parts, ...over });
const A = (pieces: number, volume = 1000): QuotePlatePart => ({ key: "a", pieces, volume });
const B = (pieces: number, volume = 1000): QuotePlatePart => ({ key: "b", pieces, volume });
const input = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  calc: CALC_VERSION, mode: "parts", spares: "ignore", laborPer: "plate",
  plates: [plate(0, [A(12)])], parts: [{ key: "a", name: "SKU 3-452", quantity: 50 }], quantity: 1, unitsPerSet: 1,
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
const orders = (a: number, b?: number): NonNullable<QuoteInput["parts"]> => [{ key: "a", name: "A", quantity: a }, ...(b ? [{ key: "b", name: "B", quantity: b }] : [])];

describe("one part, 12 per plate, 50 ordered", () => {
  test("the unit price comes from one plate and the order from the pieces ordered", () => {
    const r = ok(input()), row = r.parts![0]!, c = ch(row);
    expect([row.name, row.perRun, row.unitCost]).toEqual(["SKU 3-452", 12, 1_000]);
    expect([c.price, c.profit, c.orderTotal, c.orderProfit]).toEqual([1_500, 500, 75_000, 25_000]);
    expect([row.sparePieces, row.runs, row.printSeconds]).toEqual([0, 5, 25 * H]); // 4 whole plates and a partial one
    const order = ch(r);
    expect([order.price, order.orderTotal, order.orderProfit, order.profitPerPrintHour, order.markupBp]).toEqual([75_000, 75_000, 25_000, 1_000, 5_000]);
  });
  test("counting the leftover pieces charges whole plates to the pieces ordered", () => {
    const r = ok(input({ spares: "charge" })), row = r.parts![0]!, c = ch(row);
    expect([row.runs, row.sparePieces, row.unitCost]).toEqual([5, 10, 1_200]);
    expect([c.price, c.orderTotal, row.orderCost, row.printSeconds]).toEqual([1_800, 90_000, 60_000, 30 * H]);
  });
  test("the unit price is the same for 1, 12 or 50 pieces", () => {
    for (const make of [input, real]) {
      const prices = [1, 12, 50, 5000].map((q) => ok(make({ parts: orders(q) })).parts![0]!.channels.map((c) => c.ok && c.price));
      expect(new Set(prices.map((p) => JSON.stringify(p))).size).toBe(1);
    }
  });
});

describe("the same work priced by plates or by parts", () => {
  const byPlate = (i: QuoteInput, quantity: number, unitsPerSet: number): QuoteInput => { const { mode: _m, parts: _p, ...rest } = i; return { ...rest, quantity, unitsPerSet }; };
  test("one plate of one part: every number of the row is the plate mode's", () => {
    for (const q of [1, 12, 50, 137]) for (const spares of ["ignore", "charge"] as const) {
      const i = real({ parts: orders(q), spares, setup: { ratePerHourMinor: 2_511, minutes: 30 }, minOrderMinor: 9_000, discountTiers: [{ minQty: 40, discountBp: 700 }], pretty: "round" });
      const p = ok(i), r = ok(byPlate(i, q, 12));
      expect([p.parts![0]!.unitCost, p.orderCost, p.runCost]).toEqual([r.unitCostAtQuantity, r.orderCost, r.runCost]);
      for (const k of [0, 1]) {
        const { breakEven: _b, ...a } = ch(p.parts![0]!, k), { breakEven: _c, ...b } = ch(r, k);
        expect(a).toEqual(b);
      }
    }
  });
  test("ordering exactly what several plates hold costs the same, give or take rounding", () => {
    const i = real({ plates: [plate(0, [A(12)]), plate(1, [B(5)], { seconds: 4 * H }), plate(2, [A(3), B(2, 2500)])], parts: orders(15, 7) });
    const parts = ok(i).orderCost, plates = ok(byPlate({ ...i, extras: i.extras.filter((e) => e.per === "plate") }, 1, 1)).orderCost + 37 * 22;
    expect(Math.abs(parts - plates)).toBeLessThanOrEqual(12);
  });
});

describe("a mixed plate", () => {
  const mixed = (over: Partial<QuoteInput> = {}) => input({ plates: [plate(0, [A(4, 3000), B(2, 6000)])], parts: orders(4, 2), ...over });
  test("its cost is split by volume and then by the pieces of each part", () => {
    const r = ok(mixed()), [a, b] = r.parts!;
    expect([a!.unitCost, b!.unitCost]).toEqual([1_500, 3_000]); // 12 000 by volume: 6 000 each
    expect([a!.orderCost + b!.orderCost, r.orderCost]).toEqual([12_000, 12_000]);
    expect([a!.mixed, a!.byCount, a!.printSeconds + b!.printSeconds]).toEqual([true, false, 6 * H]);
  });
  test("with a volume missing it is split by pieces, and says so", () => {
    const [a, b] = ok(mixed({ plates: [plate(0, [A(4, 3000), B(2, 0)])] })).parts!;
    expect([a!.byCount, b!.byCount, a!.unitCost, b!.unitCost]).toEqual([true, true, 2_000, 2_000]);
  });
  test("an extra per piece goes by pieces, never by volume", () => {
    const [a, b] = ok(mixed({ extras: [{ key: "bag", label: "Bag", unitMinor: 100, qtyE3: 1000, per: "piece" }] })).parts!;
    expect([a!.unitCost, b!.unitCost]).toEqual([1_600, 3_100]);
  });
  test("whole plates: the part that needs the most sets how often the plate is printed", () => {
    const i = mixed({ spares: "charge", parts: orders(50, 20) }), r = ok(i);
    expect(r.parts!.map((p) => [p.runs, p.sparePieces])).toEqual([[13, 2], [13, 6]]);
    expect(r.orderCost).toBe(13 * 12_000);
    expect([...partsProduction(i).prints]).toEqual([[0, 13]]);
    expect(partsProduction(i).pieces).toBe(78);
  });
  test("plates chained by a shared part are printed together", () => {
    const i = input({ spares: "charge", plates: [plate(0, [A(4)]), plate(1, [A(2), B(1)]), plate(2, [{ key: "c", pieces: 10, volume: 1 }])], parts: [...orders(6, 5), { key: "c", name: "C", quantity: 1 }] });
    expect(ok(i).parts!.map((p) => [p.key, p.runs, p.perRun])).toEqual([["a", 5, 6], ["b", 5, 1], ["c", 1, 10]]);
  });
  test("shares of a plate always add up, however uneven", () => {
    const { shares } = plateShares({ parts: [A(1, 1), B(3, 7), { key: "c", pieces: 999, volume: 123_456_789 }] });
    expect(total(shares)).toBe(1_000_000);
  });
});

describe("the rows add up to the order", () => {
  const i = real({
    plates: [plate(0, [A(12)]), plate(1, [A(3, 811), B(7, 1_234)], { seconds: 12_345 })], parts: orders(50, 33),
    setup: { ratePerHourMinor: 2_511, minutes: 45 }, extras: [...real().extras, { key: "ship", label: "Pack", unitMinor: 777, qtyE3: 1000, per: "order" }],
    shipping: { mode: "customer", minor: 1_500 }, tax: { name: "IVA", bp: 2100, included: false, shipping: true }, pretty: "round",
  });
  test.each([["left out", "ignore"], ["charged", "charge"]] as const)("spares %s", (_n, spares) => {
    const r = ok({ ...i, spares });
    expect(total(r.parts!.map((p) => p.orderCost))).toBe(r.orderCost);
    expect(total(r.lines.map((l) => l.perOrder))).toBe(r.orderCost);
    for (const l of r.lines) if (l.detail) expect(total(l.detail.map((d) => d.minor)), l.id).toBe(l.perOrder);
    for (const k of [0, 1]) {
      const order = ch(r, k), rows = r.parts!.map((p) => ch(p, k));
      expect(total(rows.map((c) => c.orderTotal))).toBe(order.orderTotal);
      expect(total(rows.map((c) => c.orderProfit))).toBe(order.orderProfit);
      rows.forEach((c, n) => expect(c.price * r.parts![n]!.quantity).toBe(c.orderTotal));
      expect(order.salesTax).toBe(Math.round((order.orderTotal + 1_500) * 0.21));
      expect(order.grandTotal).toBe(order.orderTotal + 1_500 + order.salesTax);
      expect(order.profit).toBe(order.net - r.orderCost);
    }
  });
  test("costs of the order are charged once, whatever the number of parts", () => {
    const with45 = ok(i), without = ok({ ...i, setup: { ratePerHourMinor: 0, minutes: 0 }, extras: real().extras });
    expect(with45.orderCost - without.orderCost).toBe(Math.round(2_511 * 0.75) + 777);
  });
  test("discounts go by each part's quantity; the order names one only when it is the same", () => {
    const tiers = { discountTiers: [{ minQty: 40, discountBp: 1000 }] }, two = { plates: [plate(0, [A(12)]), plate(1, [B(12)])] };
    const r = ok(input({ ...two, ...tiers, parts: orders(50, 10) }));
    expect(r.parts!.map((p) => ch(p).price)).toEqual([1_350, 1_500]);
    expect([ch(r).flags.discounted, ch(r).effectiveDiscountBp]).toEqual([false, 0]);
    expect(ch(ok(input({ ...two, ...tiers, parts: orders(50, 50) }))).effectiveDiscountBp).toBe(1000);
  });
  test("a minimum order lifts every part and is reached by the order, not by each part", () => {
    const two = { plates: [plate(0, [A(12)]), plate(1, [B(12)])], parts: orders(3, 1) };
    expect(ch(ok(input({ ...two, minOrderMinor: 6_000 }))).orderTotal).toBe(6_000); // already there: 4 × 1 500
    const r = ok(input({ ...two, minOrderMinor: 10_000 }));
    expect(ch(r).orderTotal).toBeGreaterThanOrEqual(10_000);
    expect(ch(r).orderTotal).toBeLessThan(10_004);
    expect(r.parts!.map((p) => ch(p).price)).toEqual([2_500, 2_500]);
    expect(ch(r).flags.minimumApplied).toBe(true);
  });
});

describe("plate mode with the rules of new quotes", () => {
  const kit = (over: Partial<QuoteInput> = {}) => { const { mode: _m, parts: _p, ...i } = input(); return { ...i, plates: [plate(0, [A(12)]), plate(1, [B(2)]), plate(2, [B(1)])], ...over } as QuoteInput; };
  test("labor is paid for every plate printed; a quote saved before keeps it once per run", () => {
    const labor = (i: QuoteInput) => ok(i).lines.find((l) => l.id === "labor")!.perOrder;
    expect(labor(kit())).toBe(3_000);
    expect(labor(kit({ plates: [plate(0, [A(12)], { copies: 2 })] }))).toBe(2_000);
    expect(labor(kit({ plates: [plate(0, [A(12)]), plate(1, [B(1)], { include: false })] }))).toBe(1_000);
    expect(labor(kit({ laborPer: undefined }))).toBe(1_000);
  });
  test("each plate's own cost includes its labor, so the plates add up to the run", () => {
    const r = ok(kit());
    expect(r.plates.map((p) => p.totalMinor)).toEqual([12_000, 12_000, 12_000]);
    expect(r.runCost).toBe(36_000);
    expect(ok(kit({ laborPer: undefined })).plates[0]!.totalMinor).toBe(11_000);
  });
  test("spares are left out of cost, price and profit until asked for", () => {
    const one = kit({ plates: [plate(0, [A(12)])], quantity: 50, unitsPerSet: 12 });
    const none = ok(one), charged = ok({ ...one, spares: "charge" }), old = ok({ ...one, spares: undefined });
    expect([none.sparePieces, none.spareCost, none.piecesPrinted, none.orderCost, ch(none).price, ch(none).orderProfit]).toEqual([0, 0, 50, 50_000, 1_500, 25_000]);
    expect([charged.sparePieces, charged.spareCost, charged.unitCostAtQuantity, ch(charged).orderTotal]).toEqual([10, 10_000, 1_200, 90_000]);
    expect([old.sparePieces, old.orderCost, ch(old).price, ch(old).orderProfit]).toEqual([10, 60_000, 1_500, 15_000]);
    expect(ch(none).profitPerPrintHour).toBe(1_000);
    for (const r of [none, charged, old]) expect(total(r.lines.map((l) => l.perPiece))).toBe(r.unitCostAtQuantity);
  });
  test("losing a whole plate counts the pieces on it, when they were counted", () => {
    const lost = (parts?: QuotePlatePart[]) => ({ ...kit({ plates: [{ ...plate(0, []), parts }] }), costs: { ...input().costs, failure: { bp: 500, mode: "plate_waste" as const, includesMachine: false } } });
    expect(plateRisk(lost([A(10), B(2)]))).toBe(plateFailBp(500, 12));
    expect(plateRisk(lost())).toBe(500);
    expect(ok({ ...lost([A(12)]), mode: "parts", parts: orders(12) }).orderCost).toBe(ok(lost([A(12)])).orderCost);
  });
});

describe("inputs that cannot be priced", () => {
  const codes = (over: Partial<QuoteInput>) => { const r = computeQuote(input(over)); return r.ok ? [] : r.problems.map((p) => `${p.code} ${p.path}`); };
  test("say what is wrong and never throw", () => {
    expect(codes({ parts: [{ key: "a", name: "A", quantity: 0 }] })).toEqual(["quantity_min parts.0.quantity"]);
    expect(codes({ plates: [plate(0, [A(0)])] })).toEqual(["pieces_min plates.0.parts.0.pieces"]);
    expect(codes({ plates: [plate(0, [])] })).toEqual(["pieces_min plates.0.parts"]);
    expect(codes({ parts: [] })).toEqual(["pieces_min plates.0.parts"]);
    expect(codes({ parts: [...orders(1), ...orders(2)] })).toEqual(["invalid_option parts"]);
    expect(codes({ plates: [plate(0, [A(12)], { include: false })] })).toEqual(["no_plates plates"]);
    expect(codes({ mode: "kit" as "parts", spares: "no" as "ignore", laborPer: "run" as "plate" })).toHaveLength(3);
    expect(codes({ parts: 3 as never })).toEqual(["invalid_option parts"]);
    expect(codes({ parts: [{ key: "a", name: "A", quantity: Number.MAX_SAFE_INTEGER }] })).toEqual(["engine_range costs"]);
  });
  test("a plate left out keeps its parts out of the order", () => {
    const r = ok(input({ plates: [plate(0, [A(12)]), plate(1, [B(0)], { include: false })], parts: orders(50, 9) }));
    expect(r.parts!.map((p) => p.key)).toEqual(["a"]);
  });
});
