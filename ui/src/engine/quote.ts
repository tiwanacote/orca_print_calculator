// Project quote on top of the untouched engine (costs.ts). Integer minor units; the engine's
// "Cents" fields carry minor units of any currency. Pricing per channel lives in quotePricing.ts.
//
// Quantity model: one "run" (a set) prints every included plate × its copies once and yields
// `unitsPerSet` sellable pieces. runs = ceil(quantity / unitsPerSet); pieces printed beyond `quantity`
// are leftovers whose cost the order carries:
//   orderCost          = production cost of `runs` runs + orderFixed
//   unitCostAtQuantity = ceil(orderCost / quantity)   (rounded up: pricing at it never loses money)
// Each line's perPiece is its share of unitCostAtQuantity (perPieceShares): the lines add up to it exactly.
// Calc version 2 (EXACT_COST_CALC) rounds each cost line once, on the whole order (computeRunsCost). Quotes saved before
// it carry no `calc` field and keep version 1, which multiplied a per-piece rounded cost: their numbers never move
// unless the user reprices them on purpose.
// Calc version 4 (PIECE_CALC) prices one piece, not the order: unitCostAtQuantity = ceil(runs' cost / pieces printed) +
// ceil(orderFixed / quantity). Pieces printed beyond the quantity are their own cost (spareCost), still in orderCost and
// orderProfit, and channelsWithSpares prices the piece as calc 3 did (spares charged to the pieces sold). A failure
// ("expected_waste") reprints one part of the plate (failure / pieces per run); "plate_waste" reprints the whole plate,
// which is what expected_waste meant before calc 4. From calc 9 (FAILURE_RATE_CALC) there is no choice: the rate is a
// percentage on filament, energy, printer wear, maintenance and fixed costs. Plate rows leave labor out from calc 4: it is paid once per run.
// orderFixed (setup labor, per-order extras, absorbed shipping) is charged once per order, not per run.
//
// Fees: channel fees apply to the item price only. Customer-paid shipping is passed through with no
// channel fee, outside the margin base (grandTotal = orderTotal + shipping + the customer's tax, when it is not
// already in the prices). A minimum order raises the per-piece price to ceil(minOrder / quantity) and re-prices it
// through the channel's fees.
// All of the above is how quotes were made up to 0.18, and it only prices those now. mode "items", what every new quote uses,
// prices products and loose parts instead (items.ts): no runs, no copies and no leftovers, and labor is paid per printed plate.
import { computeCost, computeRunsCost, type CostBreakdown, type EngineInput, type MaterialRate } from "./costs";
import { MAX_MARKUP_BP } from "../state/markup";
import { DAY_S, type QuoteDay } from "./daily";
import { computeItems, pricedPlates, type ItemRow } from "./items";
import { ceilDiv, engineCosts, engineExtras, EXACT_COST_CALC, FAILURE_RATE_CALC, isPiece, LEGACY_CALC, MARKUP_CALC, mergeMaterials, orderLines, overflow, PART_RATE_CALC, perPieceShares, PIECE_CALC, PLATE_PARTS_CALC,
  plateRow, PRECISE_CALC, pricingRules, safe, TIER_RECOVERY_CALC } from "./quoteCosts";
import { duplicateThresholds, MAX_TAX_BP, PRETTY_MODES, priceChannel, type ChannelOk, type ChannelQuote, type DiscountTier, type PrettyMode, type QuoteChannel, type QuoteTax } from "./quotePricing";

export { CALC_VERSION, EXACT_COST_CALC, FAILURE_RATE_CALC, LEGACY_CALC, MARKUP_CALC, PART_RATE_CALC, perPieceShares, PIECE_CALC, plateFailBp, PLATE_PARTS_CALC, plateRisk, PRECISE_CALC, RATE_ON_COST, TIER_RECOVERY_CALC } from "./quoteCosts";
export type { QuoteDay, Workday } from "./daily";
export type { DayUse, ItemPartRow, ItemRow, MarkupOf, PieceCost, RowDays } from "./items";
export type { ChannelOk, ChannelQuote, DiscountTier, PrettyMode, QuoteChannel, QuoteTax } from "./quotePricing";
export type QuoteSlot = { n: number; gramsMg: number; pricePerKgMinor: number; rate?: MaterialRate; label: string; key: string };
/** Pieces of one part on one print of a plate. `volume`: one piece's, in any one unit (only the shares count); 0 = not known.
 *  `full`: the pieces of it a full plate takes, when this one is not full; it only counts for the plate left printing at night. */
export type QuotePlatePart = { key: string; pieces: number; volume: number; full?: number };
/** The printer of a plate as it is priced: its power (W × 10), price and lifetime. */
export type QuoteMachine = EngineInput["machine"];
/** `parts`: the pieces counted on this plate. Absent = nobody counted them.
 *  `machine`: by items, the printer of this plate when it is not `costs.machine`. Absent on every plate = one printer for all. */
export type QuotePlate = { index: number; name?: string; seconds: number; include: boolean; copies: number; slots: QuoteSlot[]; parts?: QuotePlatePart[]; machine?: QuoteMachine };
/** A row of the quote. A product takes `units` pieces of each of its parts; a loose part is a row of one part and one unit.
 *  `markupBp`: typed for the whole row, or for one of its parts. Absent: worked out (items.ts). */
export type QuoteItem = { id: string; name: string; quantity: number; markupBp?: number; of: { key: string; units: number; markupBp?: number }[] };
/** `catalogKey`: the catalog item this row came from (optional: rows saved without it are matched by name).
 *  `item`: by items, a "piece" extra is paid per unit of this row only. Absent: per unit of every row. */
export type QuoteExtra = { key: string; label: string; unitMinor: number; qtyE3: number; per: "piece" | "plate" | "order"; catalogKey?: string; item?: string };
export type FailureRule = Pick<EngineInput["failure"], "mode" | "includesMachine">;
export type QuoteCosts = Pick<EngineInput, "machine" | "kwhE4" | "failure" | "depreciationEnabled" | "maintenancePerHourCents" | "labor" | "fixedCostPerPrintHourCents">;
export type QuoteInput = {
  /** Calculation version this input was priced with; absent = 1. New quotes are stamped with CALC_VERSION. */
  calc?: number;
  plates: QuotePlate[];
  unitsPerSet?: number; // default 1
  quantity: number;
  // Passed straight through to the engine.
  costs: QuoteCosts;
  setup: { ratePerHourMinor: number; minutes: number };
  extras: QuoteExtra[];
  shipping: { mode: "absorbed" | "customer"; minor: number };
  channels: QuoteChannel[];
  targetMarginBp: number;
  targetMarkupBp?: number;
  discountTiers: DiscountTier[];
  pretty: PrettyMode;
  minOrderMinor: number;
  /** The customer's tax. Absent = none, so a quote saved before it existed keeps its total and stays unedited. */
  tax?: QuoteTax;
  /** "items": each row of `items` has its own price and quantity; `quantity` and `unitsPerSet` are 1, the order being the unit, and
   *  costs.labor.minutes are for each printed plate. Absent: a quote from before items, priced by runs of its plates. */
  mode?: "items";
  items?: QuoteItem[];
  /** By items: the hours of a day and the profit asked of each. Absent, or with no goal: the markup sets the prices. */
  day?: QuoteDay;
};
export type ProblemCode =
  | "not_integer" | "negative" | "quantity_min" | "units_per_set_min" | "copies_min" | "no_plates"
  | "no_items" | "part_missing" | "pieces_min" | "discount_range" | "duplicate_tier" | "invalid_option" | "material_price_conflict" | "engine_range" | "overflow";
export type Problem = { code: ProblemCode; path: string };
export type QuoteLine = { id: string; perPiece: number; perOrder: number; detail?: { key: string; minor: number }[] };
/** One plate copy, i.e. one set's worth of that plate (not per piece when unitsPerSet > 1). pieceMinor: this plate's share of one piece (totalMinor / unitsPerSet). */
export type PlateRow = { index: number; name?: string; include: boolean; copies: number; seconds: number; gramsMg: number; unitMinor: number; totalMinor: number; pieceMinor: number };
export type BatchRow = { quantity: number; unitCostAtQuantity: number; channels: ChannelQuote[] };
export type QuoteOk = {
  ok: true; materials: EngineInput["materials"]; printSeconds: number; runs: number; piecesPrinted: number;
  /** Leftover pieces printed beyond the quantity (runs × unitsPerSet − quantity); their cost is in the order. */
  sparePieces: number;
  project: CostBreakdown; plates: PlateRow[]; lines: QuoteLine[];
  unitCost: number; orderFixed: number; orderCost: number; unitCostAtQuantity: number;
  /** Exact production cost of one run (every included plate × copies once), order-level costs left out. */
  runCost: number;
  /** Calc 4: what the spare pieces cost (orderCost − unitCostAtQuantity × quantity); 0 before calc 4 or with no spares. */
  spareCost: number;
  channels: ChannelQuote[]; comparison: ChannelOk[]; batchTable: BatchRow[];
  /** Mode "items" only. Everything above is then the whole order, as one unit. */
  items?: ItemRow[];
};
export type QuoteResult = QuoteOk | { ok: false; problems: Problem[] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Required objects and arrays exist, so later checks cannot throw a TypeError. */
function shapeProblems(input: unknown): Problem[] {
  const out: Problem[] = [];
  const need = (v: unknown, path: string, list = false) => {
    const good = list ? Array.isArray(v) : isObj(v);
    if (!good) out.push({ code: "invalid_option", path });
    return good;
  };
  const each = (v: unknown, path: string, inner?: (x: Record<string, unknown>, at: string) => void) => {
    if (need(v, path, true)) (v as unknown[]).forEach((x, k) => { if (need(x, `${path}.${k}`) && inner) inner(x as Record<string, unknown>, `${path}.${k}`); });
  };
  if (!need(input, "input")) return out;
  const i = input as Record<string, unknown>;
  if (need(i.costs, "costs")) ["machine", "failure", "labor"].forEach((k) => need((i.costs as Record<string, unknown>)[k], `costs.${k}`));
  need(i.setup, "setup");
  need(i.shipping, "shipping");
  each(i.plates, "plates", (pl, at) => { each(pl.slots, `${at}.slots`); if (pl.parts !== undefined) each(pl.parts, `${at}.parts`); if (pl.machine !== undefined) need(pl.machine, `${at}.machine`); });
  if (i.items !== undefined) each(i.items, "items", (x, at) => each(x.of, `${at}.of`));
  if (i.day !== undefined) need(i.day, "day");
  each(i.extras, "extras");
  each(i.channels, "channels", (c, at) => each(c.tiers, `${at}.tiers`));
  each(i.discountTiers, "discountTiers");
  return out;
}

/** Every number in the input must be a safe, non-negative integer. */
function numberProblems(v: unknown, path: string): Problem[] {
  if (typeof v === "number") return !Number.isSafeInteger(v) ? [{ code: "not_integer", path }] : v < 0 ? [{ code: "negative", path }] : [];
  if (!v || typeof v !== "object") return [];
  return Object.entries(v).flatMap(([k, x]) => numberProblems(x, path ? `${path}.${k}` : k));
}

function ruleProblems(i: QuoteInput): Problem[] {
  const p: Problem[] = [];
  const at = (cond: boolean, code: ProblemCode, path: string) => { if (cond) p.push({ code, path }); };
  at(i.quantity < 1, "quantity_min", "quantity");
  at(i.unitsPerSet !== undefined && i.unitsPerSet < 1, "units_per_set_min", "unitsPerSet");
  at(!i.plates.some((x) => x.include), "no_plates", "plates");
  i.plates.forEach((x, k) => at(x.include && x.copies < 1, "copies_min", `plates.${k}.copies`));
  i.plates.forEach((x, k) => x.slots.forEach(({ rate }, j) => {
    if (rate !== undefined) at(!Number.isSafeInteger(rate?.minor) || rate.minor < 1 || !Number.isSafeInteger(rate.mg) || rate.mg < 1, "invalid_option", `plates.${k}.slots.${j}.rate`);
  }));
  const duplicates = duplicateThresholds(i.discountTiers);
  i.discountTiers.forEach((t, k) => {
    at(duplicates.has(t.minQty), "duplicate_tier", `discountTiers.${k}.minQty`);
    at(t.minQty < 1, "quantity_min", `discountTiers.${k}.minQty`);
    at(t.discountBp >= 10000, "discount_range", `discountTiers.${k}.discountBp`);
  });
  at(i.calc !== undefined && ![LEGACY_CALC, EXACT_COST_CALC, MARKUP_CALC, PIECE_CALC, PART_RATE_CALC, PLATE_PARTS_CALC, PRECISE_CALC, TIER_RECOVERY_CALC, FAILURE_RATE_CALC].includes(i.calc), "invalid_option", "calc");
  at(i.targetMarkupBp !== undefined && (!Number.isSafeInteger(i.targetMarkupBp) || i.targetMarkupBp > MAX_MARKUP_BP), "invalid_option", "targetMarkupBp");
  at(!PRETTY_MODES.includes(i.pretty), "invalid_option", "pretty");
  at(i.shipping.mode !== "absorbed" && i.shipping.mode !== "customer", "invalid_option", "shipping.mode");
  at(i.tax !== undefined && (!isObj(i.tax) || typeof i.tax.name !== "string" || !Number.isSafeInteger(i.tax.bp) || i.tax.bp < 1 || i.tax.bp > MAX_TAX_BP
    || typeof i.tax.included !== "boolean" || typeof i.tax.shipping !== "boolean"), "invalid_option", "tax");
  i.extras.forEach((e, k) => at(!["piece", "plate", "order"].includes(e.per), "invalid_option", `extras.${k}.per`));
  at(!["markup", "expected_waste", "plate_waste"].includes(i.costs.failure.mode), "invalid_option", "costs.failure.mode");
  at(i.mode !== undefined && i.mode !== "items", "invalid_option", "mode");
  i.plates.forEach((x, k) => x.parts?.forEach((y, j) => at(x.include && y.pieces < 1, "pieces_min", `plates.${k}.parts.${j}.pieces`)));
  const markup = (v: number | undefined): boolean => v === undefined || (Number.isSafeInteger(v) && v <= MAX_MARKUP_BP);
  at(i.day !== undefined && (![i.day.attendedS, i.day.unattendedS, i.day.goalMinor].every(Number.isSafeInteger) || i.day.attendedS + i.day.unattendedS > DAY_S), "invalid_option", "day");
  i.plates.forEach((x, k) => x.parts?.forEach((y, j) => at(y.full !== undefined && !Number.isSafeInteger(y.full), "invalid_option", `plates.${k}.parts.${j}.full`)));
  if (i.mode === "items") {
    const items = i.items ?? [], on = new Set(i.plates.flatMap((x) => (x.include ? (x.parts ?? []).map((y) => y.key) : [])));
    at(!items.length && i.plates.some((x) => x.include), "no_items", "items");
    at(new Set(items.map((x) => x.id)).size < items.length, "invalid_option", "items");
    items.forEach((x, k) => {
      at(x.quantity < 1, "quantity_min", `items.${k}.quantity`);
      at(!markup(x.markupBp), "invalid_option", `items.${k}.markupBp`);
      at(!x.of.length, "part_missing", `items.${k}.of`);
      at(new Set(x.of.map((o) => o.key)).size < x.of.length, "invalid_option", `items.${k}.of`);
      x.of.forEach((o, j) => { at(o.units < 1, "pieces_min", `items.${k}.of.${j}.units`); at(!markup(o.markupBp), "invalid_option", `items.${k}.of.${j}.markupBp`); at(!on.has(o.key), "part_missing", `items.${k}.of.${j}`); });
    });
  }
  return p;
}

type Project = Omit<QuoteOk, "ok" | "lines" | "orderFixed" | "orderCost" | "unitCostAtQuantity" | "spareCost" | "channels" | "comparison" | "batchTable" | "items">;
/** The project's engine input (one run's worth), kept so every quantity row can price whole runs exactly. */
type Built = { project: Project; engine: EngineInput };

function buildProject(i: QuoteInput, materials: EngineInput["materials"]): Built {
  const included = i.plates.filter((p) => p.include);
  const printSeconds = included.reduce((s, p) => s + p.seconds * p.copies, 0), copies = included.reduce((n, p) => n + p.copies, 0);
  const unitsPerSet = i.unitsPerSet ?? 1;
  const runs = Math.ceil(i.quantity / unitsPerSet), piecesPrinted = runs * unitsPerSet;
  // quantity 1 then batchCostCents set here, so a huge quantity is an overflow problem, not an engine error.
  const engine: EngineInput = { ...engineCosts(i), materials, printSeconds, unitsPerPrint: unitsPerSet, extras: engineExtras(i.extras, copies), quantity: 1 };
  const one = computeCost(engine);
  const project = { ...one, batchCostCents: safe(one.unitCostCents * i.quantity) };
  return { engine, project: { materials, printSeconds, runs, piecesPrinted, sparePieces: piecesPrinted - i.quantity, project, plates: i.plates.map((p) => plateRow(i, p)), unitCost: project.unitCostCents, runCost: computeRunsCost(engine, 1).totalCents } };
}

type RunsCost = ReturnType<typeof computeRunsCost>;
const lineOf = ({ id, cents, detail }: RunsCost["lines"][number]): QuoteLine => ({ id, perPiece: 0, perOrder: cents, ...(detail ? { detail: detail.map((d) => ({ key: d.key, minor: d.cents })) } : {}) });

/** Cost and every channel's pricing at quantity q (q > 0). */
function atQuantity(i: QuoteInput, { project: p, engine }: Built, q: number) {
  const qi = { ...i, quantity: q };
  const runs = Math.ceil(q / (i.unitsPerSet ?? 1)), pieces = runs * (i.unitsPerSet ?? 1);
  const order = orderLines(qi);
  const orderFixed = order.reduce((s, l) => s + l.perOrder, 0);
  const exact = (i.calc ?? LEGACY_CALC) >= EXACT_COST_CALC ? computeRunsCost(engine, runs) : null;
  const orderCost = safe((exact ? exact.totalCents : safe(p.unitCost * pieces)) + orderFixed);
  // calc 4: one piece's share of the runs plus its share of the order-level costs; the spares are their own cost, their exact
  // share of the runs (rounded up), never what is left after the per-piece ceilings (those can round it away)
  const piece = exact && isPiece(i) ? { prod: ceilDiv(exact.totalCents, pieces), fixed: ceilDiv(orderFixed, q) } : null;
  const unitCostAtQuantity = piece ? piece.prod + piece.fixed : ceilDiv(orderCost, q);
  const spareCost = piece ? ceilDiv(safe(exact!.totalCents * (pieces - q)), pieces) : 0;
  const ctx = {
    quantity: q, unitCostAtQuantity, orderCost, ...pricingRules(i), minOrderMinor: i.minOrderMinor,
    orderPrintSeconds: p.printSeconds * runs, customerShippingMinor: i.shipping.mode === "customer" ? i.shipping.minor : 0, tax: i.tax,
  };
  // v1: engine lines rounded per piece, then × pieces (each perOrder within 0.5 × pieces of exact).
  // v2: lines rounded once on the whole order, so they add up to the production cost in orderCost.
  const engineLines: QuoteLine[] = exact ? exact.lines.map(lineOf) : p.project.lines.map((l) => ({ ...lineOf(l), perOrder: safe(l.cents * pieces) }));
  const lines = piece ? [...perPieceShares(engineLines, pieces, piece.prod), ...perPieceShares(order, q, piece.fixed)] : perPieceShares([...engineLines, ...order], q, unitCostAtQuantity);
  return { lines, orderFixed, orderCost, unitCostAtQuantity, spareCost, channels: i.channels.map((c) => priceChannel(c, ctx)) };
}

export function computeQuote(i: QuoteInput): QuoteResult {
  const shapeErrors = shapeProblems(i);
  if (shapeErrors.length) return { ok: false, problems: shapeErrors };
  const shape = [...numberProblems(i, ""), ...ruleProblems(i)];
  const priced = i.mode === "items" && !shape.length ? pricedPlates(i) : null; // a plate no row takes a part from is not paid for
  const merged = mergeMaterials(priced ? i.plates.map((p) => ({ ...p, include: priced.has(p.index) })) : i.plates);
  const problems = [...shape, ...merged.problems];
  if (problems.length) return { ok: false, problems };
  try {
    if (i.mode === "items") return computeItems(i, merged.materials);
    const built = buildProject(i, merged.materials);
    const p = built.project;
    const now = atQuantity(i, built, i.quantity);
    const comparison = now.channels.filter((c): c is ChannelOk => c.ok).sort((a, b) => b.orderProfit - a.orderProfit);
    const qs = [...new Set([...i.discountTiers.map((t) => t.minQty), i.quantity])].sort((a, b) => a - b);
    const batchTable = qs.map((q) => {
      const r = q === i.quantity ? now : atQuantity(i, built, q);
      return { quantity: q, unitCostAtQuantity: r.unitCostAtQuantity, channels: r.channels };
    });
    return { ok: true, ...p, ...now, comparison, batchTable };
  } catch (e) {
    if (e === overflow) return { ok: false, problems: [{ code: "overflow", path: "quantity" }] };
    if (e instanceof RangeError) return { ok: false, problems: [{ code: "engine_range", path: "costs" }] };
    throw e;
  }
}
