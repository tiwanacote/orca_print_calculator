// The profit a printer makes a day and the markup that reaches it (engine/daily.ts, engine/items.ts): the two cases of the example the
// feature was agreed on, which markup wins, and what stays as it was when no profit per day is asked.
import { describe, expect, test } from "vitest";
import { itemDays } from "../src/engine/items";
import { workedSeconds, type Workday } from "../src/engine/daily";
import { CALC_VERSION, computeQuote, type ChannelOk, type QuoteDay, type QuoteInput, type QuoteItem, type QuoteOk, type QuotePlate, type QuotePlatePart } from "../src/engine/quote";

const H = 3600;
const CH = { id: "d", name: "Direct", taxBp: 0, surchargeCents: 0, tiers: [{ minPriceCents: 0, pctBp: 0, fixedCents: 0, shippingCents: 0 }] };
const FEES = { id: "m", name: "Market", taxBp: 600, surchargeCents: 50, tiers: [{ minPriceCents: 0, pctBp: 1400, fixedCents: 600, shippingCents: 0 }] };
const HOURS: Workday = { attendedS: 7 * H, unattendedS: 13 * H };
const DAY: QuoteDay = { ...HOURS, goalMinor: 3_000_000 }; // $ 30 000 a day
const part = (key: string, pieces: number, over: Partial<QuotePlatePart> = {}): QuotePlatePart => ({ key, pieces, volume: 1000, ...over });
/** A plate that costs `cost` (its filament: 100 g) and takes `hours`. */
const plate = (index: number, hours: number, cost: number, ...parts: QuotePlatePart[]): QuotePlate =>
  ({ index, include: true, copies: 1, seconds: hours * H, slots: [{ n: 1, key: `m${index}`, label: "PLA", gramsMg: 100_000, pricePerKgMinor: cost * 10 }], parts });
/** Part A: wide and low, 2 pieces in 3 h. Part B: small, 20 pieces in 10 h. Each piece costs $ 2 000. */
const PLATES = [plate(0, 3, 400_000, part("a", 2)), plate(1, 10, 4_000_000, part("b", 20))];
const loose = (key: string, quantity = 1, markupBp?: number): QuoteItem => ({ id: `part:${key}`, name: key.toUpperCase(), quantity, ...(markupBp === undefined ? {} : { markupBp }), of: [{ key, units: 1 }] });
const input = (over: Partial<QuoteInput> = {}): QuoteInput => ({
  calc: CALC_VERSION, mode: "items", plates: PLATES, items: [loose("a"), loose("b")], quantity: 1, unitsPerSet: 1,
  costs: { machine: { wattsW10: 0, acquisitionCents: 0, lifetimeHours: 0 }, kwhE4: 0, failure: { bp: 0, mode: "markup", includesMachine: true }, depreciationEnabled: false, maintenancePerHourCents: 0, labor: { perHourCents: 0, minutes: 0 }, fixedCostPerPrintHourCents: 0 },
  setup: { ratePerHourMinor: 0, minutes: 0 }, extras: [], shipping: { mode: "customer", minor: 0 }, channels: [CH], targetMarginBp: 5000, targetMarkupBp: 10_000, discountTiers: [], pretty: "none", minOrderMinor: 0, day: DAY,
  ...over,
});
const ok = (i: QuoteInput): QuoteOk => { const r = computeQuote(i); if (!r.ok) throw new Error(JSON.stringify(r.problems)); return r; };
const ch = (r: { channels: QuoteOk["channels"] }, k = 0): ChannelOk => { const c = r.channels[k]!; if (!c.ok) throw new Error(c.problem); return c; };
const rows = (over: Partial<QuoteInput> = {}) => ok(input(over)).items!;
/** Units a day, and what they leave. */
const perDay = (i: QuoteInput, hours: Workday = HOURS) => { const days = itemDays(i, hours), r = ok(i); return r.items!.map((x) => { const u = days.get(x.id)!.unit!; return { units: 1 / u.days, profit: ch(x).profit / u.days }; }); };
const near = (v: number, to: number, by = 1) => expect(Math.abs(v - to), `${v} is not ${to}`).toBeLessThanOrEqual(by);

describe("pieces a day", () => {
  test("the day repeats the plate, the night prints one", () => {
    expect([workedSeconds(HOURS, 3 * H), workedSeconds(HOURS, 10 * H), workedSeconds(HOURS, 40 * H)]).toEqual([10 * H, 17 * H, 20 * H]);
    const [a, b] = perDay(input());
    near(a!.units, 7 / 1.5 + 2, 1e-9); // 6.67
    near(b!.units, 34, 1e-9);
  });
  test("a plate longer than the night only counts what is printed in it", () => {
    const [x] = perDay(input({ plates: [plate(0, 26, 400_000, part("a", 4))], items: [loose("a")] }));
    near(x!.units, 20 / 6.5, 1e-9);
  });
  test("other hours: 10 with somebody and 10 with nobody", () => {
    const [a, b] = perDay(input(), { attendedS: 10 * H, unattendedS: 10 * H });
    near(a!.units, 10 / 1.5 + 2, 1e-9);
    near(b!.units, 40, 1e-9);
  });
  test("a plate quoted half full: what a full one takes counts at night, and the time of a piece stays", () => {
    const half = (full?: number) => input({ plates: [plate(0, 1, 400_000, part("a", 2, full === undefined ? {} : { full }))], items: [loose("a")] });
    near(perDay(half())[0]!.units, 14 + 2, 1e-9);
    near(perDay(half(10))[0]!.units, 14 + 10, 1e-9);
    near(perDay(half(500))[0]!.units, 14 + 26, 1e-9); // the night ends first
    near(perDay(half(1))[0]!.units, 14 + 2, 1e-9); // less than the plate already holds says nothing
    expect(itemDays(half(10), HOURS).get("part:a")!.unit!.seconds).toBe(1800);
  });
  test("a mixed plate splits its time as it splits its cost, and what it takes whole is one plate", () => {
    const i = input({ plates: [plate(0, 3, 400_000, part("a", 4, { volume: 3000 }), part("b", 2, { volume: 6000 }))], items: [{ id: "prod:p", name: "", quantity: 1, of: [{ key: "a", units: 4 }, { key: "b", units: 2 }] }] });
    const row = itemDays(i, HOURS).get("prod:p")!;
    near(row.unit!.seconds, 3 * H, 1e-6);
    near(row.unit!.days, 0.3, 1e-9);
    near(row.parts.get("a")!.seconds, 0.375 * H, 1e-6);
  });
  test("a part on two plates averages them; one with no known time leaves it unknown", () => {
    const two = [plate(0, 3, 400_000, part("a", 2)), plate(1, 10, 400_000, part("a", 20))];
    near(itemDays(input({ plates: two, items: [loose("a")] }), HOURS).get("part:a")!.unit!.days, (3 / 10 + 10 / 17) / 22, 1e-12);
    const gone = itemDays(input({ plates: [two[0]!, { ...two[1]!, seconds: 0 }], items: [loose("a")] }), HOURS).get("part:a")!;
    expect([gone.unit, gone.parts.get("a")]).toEqual([null, null]);
    expect(itemDays(input(), { attendedS: 0, unattendedS: 0 }).get("part:a")!.unit).toBeNull();
  });
});

describe("case 1: the profit per day is given and the markup follows", () => {
  test("$ 30 000 a day: 225% for the wide part, 44% for the small one", () => {
    const [a, b] = rows();
    expect([ch(a!).profit, ch(a!).price, a!.markup.bp]).toEqual([450_000, 650_000, 22_500]);
    expect([ch(b!).profit, ch(b!).price, b!.markup.bp]).toEqual([88_236, 288_236, 4_412]); // 30 000 / 34 = 882.35…, up to the cent
    expect([a!.markup.goal, a!.markup.auto]).toEqual([true, 22_500]);
    for (const x of perDay(input())) near(x.profit, 3_000_000, 40);
  });
  test("it goes under the quote's markup as well as over it", () => {
    const [a, b] = rows({ targetMarkupBp: 10_000 });
    expect([a!.markup.bp > 10_000, b!.markup.bp < 10_000]).toEqual([true, true]);
  });
  test("a markup over 1000% is reached: the limit is only for what is typed", () => {
    const [a] = rows({ day: { ...DAY, goalMinor: 60_000_000 } });
    expect([a!.markup.bp, ch(a!).profit]).toEqual([450_000, 9_000_000]);
  });
  test("fees and tax go on top: every channel leaves the same a day", () => {
    const [a] = rows({ channels: [CH, FEES] });
    expect(ch(a!, 1).price).toBeGreaterThan(ch(a!).price);
    near(ch(a!, 1).profit, 450_000, 1);
    expect(ch(a!, 1).flags.belowTarget).toBe(false);
  });
  test("price rounding only raises it", () => {
    for (const pretty of ["round", "ending9", "step5"] as const) for (const x of perDay(input({ pretty }))) expect(x.profit).toBeGreaterThanOrEqual(3_000_000);
  });
  test("a quantity discount takes it under, and says so", () => {
    const [a, b] = rows({ items: [loose("a", 50), loose("b", 1)], discountTiers: [{ minQty: 10, discountBp: 1000 }] });
    expect([ch(a!).price, ch(a!).flags.belowTarget, ch(b!).flags.belowTarget]).toEqual([585_000, true, false]);
  });
  test("a minimum order still lifts every row", () => {
    const r = ok(input({ minOrderMinor: 2_000_000 }));
    expect(ch(r).orderTotal).toBeGreaterThanOrEqual(2_000_000);
    for (const x of r.items!) expect(ch(x).flags.minimumApplied).toBe(true);
  });
});

describe("case 2: the markup is typed and the profit per day follows", () => {
  test("100% on both: $ 13 333 a day and $ 68 000", () => {
    const i = input({ items: [loose("a", 1, 10_000), loose("b", 1, 10_000)] }), [a, b] = perDay(i);
    expect(ok(i).items!.map((x) => ch(x).price)).toEqual([400_000, 400_000]);
    near(a!.profit, 1_333_333, 1);
    near(b!.profit, 6_800_000, 1);
  });
  test("one row's markup moves that row alone, and the worked out one is still known", () => {
    const [a, b] = rows({ items: [loose("a", 1, 10_000), loose("b")] }), before = rows();
    expect(a!.markup).toEqual({ bp: 10_000, auto: 22_500, goal: false, parts: [{ bp: 10_000, auto: 10_000 }] });
    expect(ch(b!).price).toBe(ch(before[1]!).price);
  });
});

describe("products", () => {
  const product = (a?: number, b?: number, markupBp?: number): QuoteItem => ({ id: "prod:p", name: "Set", quantity: 3, ...(markupBp === undefined ? {} : { markupBp }), of: [{ key: "a", units: 1, ...(a === undefined ? {} : { markupBp: a }) }, { key: "b", units: 2, ...(b === undefined ? {} : { markupBp: b }) }] });
  test("each part brings its own profit, so the product makes the day's profit too", () => {
    const i = input({ items: [product()] }), [p] = rows({ items: [product()] });
    expect(p!.asked).toEqual({ parts: [450_000, 176_471], other: 0 });
    expect(ch(p!).price).toBe(600_000 + 450_000 + 176_471);
    expect(p!.markup.parts.map((x) => x.bp)).toEqual([22_500, 4_412]);
    near(perDay(i)[0]!.profit, 3_000_000, 10);
  });
  test("its profit per day is the average of its parts', by the printer time each takes", () => {
    const i = input({ items: [product(10_000, 10_000)] }), d = itemDays(i, HOURS).get("prod:p")!, [a, b] = [d.parts.get("a")!.days, 2 * d.parts.get("b")!.days];
    near(perDay(i)[0]!.profit, (1_333_333.33 * a + 6_800_000 * b) / (a + b), 1);
  });
  test("a part's markup wins over the product's, and that one over the worked out", () => {
    const [p] = rows({ items: [product(5_000, undefined, 20_000)] });
    expect(p!.asked!.parts).toEqual([100_000, 800_000]);
    expect(p!.markup.parts).toEqual([{ bp: 5_000, auto: 20_000 }, { bp: 20_000, auto: 20_000 }]);
    expect(p!.markup.bp).toBe(15_000); // 900 000 on 600 000
    const [q] = rows({ items: [product(5_000)] });
    expect(q!.asked!.parts).toEqual([100_000, 176_471]);
    expect(q!.markup.parts[0]).toEqual({ bp: 5_000, auto: 22_500 });
  });
  test("with one markup for everything it is priced as a whole, like before", () => {
    const [p] = rows({ items: [product(undefined, undefined, 5_000)] });
    expect([p!.asked, ch(p!).price]).toEqual([undefined, 900_000]);
  });
});

describe("what takes no printer time", () => {
  const extras = [{ key: "nut", label: "Nut", unitMinor: 10_000, qtyE3: 1000, per: "piece" as const }];
  const setup = { ratePerHourMinor: 20_000, minutes: 60 };
  test("extras and setup enter at cost, so the row makes the day's profit and no more", () => {
    const [a] = rows({ items: [loose("a")], extras, setup });
    expect([a!.unitCost, ch(a!).price, a!.asked]).toEqual([230_000, 680_000, { parts: [450_000], other: 0 }]);
    expect(a!.markup.bp).toBe(19_565); // the average, over everything it costs
  });
  test("with a markup typed on the row they carry it", () => {
    const [a] = rows({ items: [loose("a", 1, 10_000)], extras, setup });
    expect([ch(a!).price, a!.asked]).toEqual([460_000, undefined]);
  });
  test("a part whose time is not known keeps the quote's markup, never its cost alone", () => {
    const [a, b] = rows({ plates: [{ ...PLATES[0]!, seconds: 0 }, PLATES[1]!], extras });
    expect([a!.markup, ch(a!).price]).toEqual([{ bp: 10_000, auto: 10_000, goal: false, parts: [{ bp: 10_000, auto: 10_000 }] }, 420_000]);
    expect(b!.markup.goal).toBe(true);
  });
});

describe("with no profit per day", () => {
  test("the hours alone change no price", () => {
    const base = input({ items: [loose("a", 7), loose("b", 40)], channels: [CH, FEES], pretty: "round", extras: [{ key: "x", label: "X", unitMinor: 37, qtyE3: 1500, per: "piece" }] });
    const { day: _day, ...none } = base;
    expect(ok({ ...base, day: { ...DAY, goalMinor: 0 } })).toEqual(ok(none));
    expect(ok(none).items!.map((x) => x.markup.bp)).toEqual([10_000, 10_000]);
  });
  test("a typed markup works on its own", () => {
    const [a, b] = rows({ day: undefined, items: [loose("a", 1, 5_000), loose("b")] });
    expect([ch(a!).price, ch(b!).price, a!.markup.auto]).toEqual([300_000, 400_000, 10_000]);
  });
});

test("the rows still add up to the order, with fees, extras and markups of every kind", () => {
  const i = input({
    items: [loose("a", 7), { id: "prod:p", name: "Set", quantity: 9, of: [{ key: "a", units: 2, markupBp: 3_333 }, { key: "b", units: 3 }] }, loose("b", 33, 7_777)],
    channels: [CH, FEES], pretty: "round", setup: { ratePerHourMinor: 2_511, minutes: 45 }, extras: [{ key: "x", label: "X", unitMinor: 37, qtyE3: 1500, per: "piece" }, { key: "o", label: "O", unitMinor: 777, qtyE3: 1000, per: "order" }],
  });
  const r = ok(i);
  for (const k of [0, 1]) {
    expect(r.items!.reduce((n, x) => n + ch(x, k).orderTotal, 0)).toBe(ch(r, k).orderTotal);
    expect(r.items!.reduce((n, x) => n + ch(x, k).orderProfit, 0)).toBe(ch(r, k).orderProfit);
  }
  expect(r.items!.reduce((n, x) => n + x.orderCost, 0)).toBe(r.orderCost);
  expect(r.items!.map((x) => ch(x, 1).flags.belowTarget)).toEqual([false, false, false]);
});

test("numbers that cannot be are refused, never thrown", () => {
  const codes = (over: Partial<QuoteInput>) => { const r = computeQuote(input(over)); return r.ok ? [] : r.problems.map((p) => `${p.code} ${p.path}`); };
  expect(codes({ day: { attendedS: 13 * H, unattendedS: 13 * H, goalMinor: 1 } })).toEqual(["invalid_option day"]);
  expect(codes({ day: { attendedS: 7 * H } as QuoteDay })).toEqual(["invalid_option day"]);
  expect(codes({ day: 3 as never })).toEqual(["invalid_option day"]);
  expect(codes({ items: [loose("a", 1, 100_001)] })).toEqual(["invalid_option items.0.markupBp"]);
  expect(codes({ items: [loose("a", 1, -1)] })).toEqual(["negative items.0.markupBp"]);
  expect(codes({ items: [{ ...loose("a"), of: [{ key: "a", units: 1, markupBp: 100_001 }] }] })).toEqual(["invalid_option items.0.of.0.markupBp"]);
  expect(codes({ plates: [plate(0, 3, 400_000, part("a", 2, { full: "x" as never }))], items: [loose("a")] })).toEqual(["invalid_option plates.0.parts.0.full"]);
});
