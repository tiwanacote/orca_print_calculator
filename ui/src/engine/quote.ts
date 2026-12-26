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
// which is what expected_waste meant before calc 4. Plate rows leave labor out from calc 4: it is paid once per run.
// orderFixed (setup labor, per-order extras, absorbed shipping) is charged once per order, not per run.
//
// Fees: channel fees apply to the item price only. Customer-paid shipping is passed through with no
// channel fee, outside the margin base (grandTotal = orderTotal + shipping + the customer's tax, when it is not
// already in the prices). A minimum order raises the per-piece price to ceil(minOrder / quantity) and re-prices it
// through the channel's fees.
// Two more choices of a new quote, absent from older ones, which keep the rules above:
//   spares "ignore": the order is `quantity` pieces and no more. Its cost is that share of a run, so what a whole run leaves over
//     is neither charged nor taken out of the profit, and a piece costs run cost / pieces per run at every quantity.
//   spares "charge": whole runs are paid by the pieces ordered, unitCostAtQuantity = ceil(orderCost / quantity).
//   laborPer "plate": the labor minutes are for each plate printed, not for a whole run.
// mode "parts" prices each part on its own instead (parts.ts).
import { computeCost, computeRunsCost, mulDivRound, type CostBreakdown, type EngineInput, type MaterialRate } from "./costs";
import { MAX_MARKUP_BP } from "../state/markup";
import { computeParts, type PartRow } from "./parts";
import { ceilDiv, engineCosts, engineExtras, EXACT_COST_CALC, isPiece, LEGACY_CALC, MARKUP_CALC, mergeMaterials, orderLines, overflow, PART_RATE_CALC, perPieceShares, PIECE_CALC, PLATE_PARTS_CALC,
  plateRow, platesPerRun, PRECISE_CALC, pricingRules, safe, TIER_RECOVERY_CALC } from "./quoteCosts";
import { duplicateThresholds, MAX_TAX_BP, PRETTY_MODES, priceChannel, type ChannelOk, type ChannelQuote, type DiscountTier, type PrettyMode, type QuoteChannel, type QuoteTax } from "./quotePricing";

export { CALC_VERSION, EXACT_COST_CALC, LEGACY_CALC, MARKUP_CALC, PART_RATE_CALC, perPieceShares, PIECE_CALC, plateFailBp, PLATE_PARTS_CALC, plateRisk, PRECISE_CALC, TIER_RECOVERY_CALC } from "./quoteCosts";
export type { PartRow } from "./parts";
export type { ChannelOk, ChannelQuote, DiscountTier, PrettyMode, QuoteChannel, QuoteTax } from "./quotePricing";
export type QuoteSlot = { n: number; gramsMg: number; pricePerKgMinor: number; rate?: MaterialRate; label: string; key: string };
/** Pieces of one part on one print of a plate. `volume`: one piece's, in any one unit (only the shares count); 0 = not known. */
export type QuotePlatePart = { key: string; pieces: number; volume: number };
/** `parts`: the pieces counted on this plate. Absent = nobody counted them. */
export type QuotePlate = { index: number; name?: string; seconds: number; include: boolean; copies: number; slots: QuoteSlot[]; parts?: QuotePlatePart[] };
/** A part the customer orders, whichever plates print it. */
export type QuotePart = { key: string; name: string; quantity: number };
/** Pieces a whole plate prints beyond the order: left out of the quote, or paid by the pieces ordered. */
export type Spares = "ignore" | "charge";
/** `catalogKey`: the catalog item this row came from (optional: rows saved without it are matched by name). */
export type QuoteExtra = { key: string; label: string; unitMinor: number; qtyE3: number; per: "piece" | "plate" | "order"; catalogKey?: string };
export type FailureMode = EngineInput["failure"]["mode"];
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
  /** "parts": each part has its own price and quantity (`parts`); `quantity` and `unitsPerSet` are 1, the order being the unit. */
  mode?: "parts";
  parts?: QuotePart[];
  /** Absent: the older rule, which leaves spares out of the price and takes their cost from the profit. */
  spares?: Spares;
  /** "plate": costs.labor.minutes are for each plate printed. Absent: for a whole run. */
  laborPer?: "plate";
};
export type ProblemCode =
  | "not_integer" | "negative" | "quantity_min" | "units_per_set_min" | "copies_min" | "no_plates"
  | "pieces_min" | "discount_range" | "duplicate_tier" | "invalid_option" | "material_price_conflict" | "engine_range" | "overflow";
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
  /** Calc 4 with spare pieces: each channel priced with the spares charged to the pieces sold; empty otherwise. */
  channelsWithSpares: ChannelQuote[];
  channels: ChannelQuote[]; comparison: ChannelOk[]; batchTable: BatchRow[];
  /** Mode "parts" only: one row per part. Everything above is then the whole order, as one unit. */
  parts?: PartRow[];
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
  each(i.plates, "plates", (pl, at) => { each(pl.slots, `${at}.slots`); if (pl.parts !== undefined) each(pl.parts, `${at}.parts`); });
  if (i.parts !== undefined) each(i.parts, "parts");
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
  at(i.calc !== undefined && ![LEGACY_CALC, EXACT_COST_CALC, MARKUP_CALC, PIECE_CALC, PART_RATE_CALC, PLATE_PARTS_CALC, PRECISE_CALC, TIER_RECOVERY_CALC].includes(i.calc), "invalid_option", "calc");
  at(i.targetMarkupBp !== undefined && (!Number.isSafeInteger(i.targetMarkupBp) || i.targetMarkupBp > MAX_MARKUP_BP), "invalid_option", "targetMarkupBp");
  at(!PRETTY_MODES.includes(i.pretty), "invalid_option", "pretty");
  at(i.shipping.mode !== "absorbed" && i.shipping.mode !== "customer", "invalid_option", "shipping.mode");
  at(i.tax !== undefined && (!isObj(i.tax) || typeof i.tax.name !== "string" || !Number.isSafeInteger(i.tax.bp) || i.tax.bp < 1 || i.tax.bp > MAX_TAX_BP
    || typeof i.tax.included !== "boolean" || typeof i.tax.shipping !== "boolean"), "invalid_option", "tax");
  i.extras.forEach((e, k) => at(!["piece", "plate", "order"].includes(e.per), "invalid_option", `extras.${k}.per`));
  at(!["markup", "expected_waste", "plate_waste"].includes(i.costs.failure.mode), "invalid_option", "costs.failure.mode");
  at(i.spares !== undefined && i.spares !== "ignore" && i.spares !== "charge", "invalid_option", "spares");
  at(i.laborPer !== undefined && i.laborPer !== "plate", "invalid_option", "laborPer");
  at(i.mode !== undefined && i.mode !== "parts", "invalid_option", "mode");
  i.plates.forEach((x, k) => x.parts?.forEach((y, j) => at(x.include && y.pieces < 1, "pieces_min", `plates.${k}.parts.${j}.pieces`)));
  if (i.mode === "parts") {
    const known = new Set((i.parts ?? []).map((x) => x.key));
    at(known.size < (i.parts ?? []).length, "invalid_option", "parts");
    (i.parts ?? []).forEach((x, k) => at(x.quantity < 1, "quantity_min", `parts.${k}.quantity`));
    i.plates.forEach((x, k) => at(x.include && (!x.parts?.length || x.parts.some((y) => !known.has(y.key))), "pieces_min", `plates.${k}.parts`));
  }
  return p;
}

type Project = Omit<QuoteOk, "ok" | "lines" | "orderFixed" | "orderCost" | "unitCostAtQuantity" | "spareCost" | "channelsWithSpares" | "channels" | "comparison" | "batchTable" | "parts">;
/** The project's engine input (one run's worth), kept so every quantity row can price whole runs exactly. */
type Built = { project: Project; engine: EngineInput };

function buildProject(i: QuoteInput, materials: EngineInput["materials"]): Built {
  const included = i.plates.filter((p) => p.include);
  const printSeconds = included.reduce((s, p) => s + p.seconds * p.copies, 0);
  const unitsPerSet = i.unitsPerSet ?? 1;
  const runs = Math.ceil(i.quantity / unitsPerSet), piecesPrinted = i.spares === "ignore" ? i.quantity : runs * unitsPerSet;
  // quantity 1 then batchCostCents set here, so a huge quantity is an overflow problem, not an engine error.
  const engine: EngineInput = { ...engineCosts(i), materials, printSeconds, unitsPerPrint: unitsPerSet, extras: engineExtras(i.extras, platesPerRun(i)), quantity: 1 };
  const one = computeCost(engine);
  const project = { ...one, batchCostCents: safe(one.unitCostCents * i.quantity) };
  return { engine, project: { materials, printSeconds, runs, piecesPrinted, sparePieces: piecesPrinted - i.quantity, project, plates: i.plates.map((p) => plateRow(i, p)), unitCost: project.unitCostCents, runCost: computeRunsCost(engine, 1).totalCents } };
}

type RunsCost = ReturnType<typeof computeRunsCost>;
const lineOf = ({ id, cents, detail }: RunsCost["lines"][number]): QuoteLine => ({ id, perPiece: 0, perOrder: cents, ...(detail ? { detail: detail.map((d) => ({ key: d.key, minor: d.cents })) } : {}) });

/** Cost and every channel's pricing at quantity q (q > 0). */
function atQuantity(i: QuoteInput, { project: p, engine }: Built, q: number) {
  const qi = { ...i, quantity: q }, units = i.unitsPerSet ?? 1;
  const runs = Math.ceil(q / units), exactOrder = i.spares === "ignore", pieces = exactOrder ? q : runs * units;
  const order = orderLines(qi);
  const orderFixed = order.reduce((s, l) => s + l.perOrder, 0);
  const exact = (i.calc ?? LEGACY_CALC) >= EXACT_COST_CALC ? exactOrder ? computeRunsCost(engine, q, units) : computeRunsCost(engine, runs) : null;
  const orderCost = safe((exact ? exact.totalCents : safe(p.unitCost * pieces)) + orderFixed);
  // calc 4: one piece's share of the runs plus its share of the order-level costs; the spares are their own cost, their exact
  // share of the runs (rounded up), never what is left after the per-piece ceilings (those can round it away). Without spares
  // that share is of one run, the same at every quantity. "charge" spreads the whole order over the pieces ordered instead.
  const base = exact && isPiece(i) && i.spares !== "charge" ? exactOrder ? { cost: computeRunsCost(engine, 1), pieces: units } : { cost: exact, pieces } : null;
  const piece = base ? { prod: ceilDiv(base.cost.totalCents, base.pieces), fixed: ceilDiv(orderFixed, q) } : null;
  const unitCostAtQuantity = piece ? piece.prod + piece.fixed : ceilDiv(orderCost, q);
  const spareCost = exact && isPiece(i) ? ceilDiv(safe(exact.totalCents * (pieces - q)), pieces) : 0;
  // with the spares charged to the pieces sold: never below the plain cost, and pieces × it covers the whole order
  const withSparesCost = unitCostAtQuantity + ceilDiv(spareCost, q);
  const ctx = {
    quantity: q, unitCostAtQuantity, orderCost, ...pricingRules(i), minOrderMinor: i.minOrderMinor,
    orderPrintSeconds: exactOrder ? Math.max(p.printSeconds > 0 ? 1 : 0, mulDivRound(p.printSeconds, q, units)) : p.printSeconds * runs,
    customerShippingMinor: i.shipping.mode === "customer" ? i.shipping.minor : 0, tax: i.tax,
  };
  // v1: engine lines rounded per piece, then × pieces (each perOrder within 0.5 × pieces of exact).
  // v2: lines rounded once on the whole order, so they add up to the production cost in orderCost.
  const engineLines: QuoteLine[] = exact ? exact.lines.map(lineOf) : p.project.lines.map((l) => ({ ...lineOf(l), perOrder: safe(l.cents * pieces) }));
  const shared = base && piece ? perPieceShares(base.cost.lines.map(lineOf), base.pieces, piece.prod) : [];
  const lines = piece ? [...engineLines.map((l, k) => ({ ...l, perPiece: shared[k]!.perPiece })), ...perPieceShares(order, q, piece.fixed)] : perPieceShares([...engineLines, ...order], q, unitCostAtQuantity);
  const channelsWithSpares = piece && pieces > q ? i.channels.map((c) => priceChannel(c, { ...ctx, unitCostAtQuantity: withSparesCost })) : [];
  return { lines, orderFixed, orderCost, unitCostAtQuantity, spareCost, channelsWithSpares, channels: i.channels.map((c) => priceChannel(c, ctx)) };
}

export function computeQuote(i: QuoteInput): QuoteResult {
  const shapeErrors = shapeProblems(i);
  if (shapeErrors.length) return { ok: false, problems: shapeErrors };
  const shape = [...numberProblems(i, ""), ...ruleProblems(i)];
  const merged = mergeMaterials(i.plates);
  const problems = [...shape, ...merged.problems];
  if (problems.length) return { ok: false, problems };
  try {
    if (i.mode === "parts") return computeParts(i, merged.materials);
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
