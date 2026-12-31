// Pure host + settings + draft -> engine input -> result mapping (docs/ux.md §5.1). No Vue, no store: unit-tested directly.
import { toChannelInput, type ChannelDef } from "../engine/channels";
import { currencyDigits, kwhE4 } from "../engine/money";
import { materialRate, minorPerKg } from "../engine/costs";
import type { Workday } from "../engine/daily";
import { itemDays, pricedPlates, type RowDays } from "../engine/items";
import { decimalString } from "../format";
import { inventoryRate, matchSlot, type SpoolmanFilament } from "../engine/match";
import { CALC_VERSION, FAILURE_RATE_CALC, LEGACY_CALC, RATE_ON_COST, type ChannelQuote, type FailureRule, type QuoteChannel, type QuoteInput, type QuoteMachine, type QuotePlate, type QuoteResult, type QuoteSlot } from "../engine/quote";
import { WORKDAY } from "./defaults";
import { draftEstimate } from "./validate";
import { snapshotGaps } from "./completeness";
import { marginOf, markupTarget } from "./markup";
import { frozenPrinter, hasWear, machineOf, platePrinter, sameMachine, selectedPrinter, type PlatePrinter } from "./printers";
import { inventoryServer, sameServer } from "./server";
import { countedParts, plateParts, quoteRows, toItems, type RowPlate, type Rows } from "./items";
import { NO_TAX } from "./tax";
import type { Defaults, Draft, HostInfo, HostPlate, HostSlot, NotCounted, PlateSnapshot, Settings, SlotMatchView, SlotSpool, SpoolerInfo, SpoolmanSpoolRow } from "./types";

export type DeriveInput = {
  settings: Settings; draft: Draft; plates: readonly HostPlate[]; host: HostInfo;
  spoolman: { filaments: readonly SpoolmanFilament[]; spools: readonly SpoolmanSpoolRow[] };
  inventoryReady?: boolean;
  spooler: SpoolerInfo; currency: string;
};
export type Derived = {
  digits: number; defaults: Defaults; selectedChannelId: string;
  /** The quote's products and loose parts; null on a quote from before items. */
  items: Rows | null;
  /** Plates (by index) the quote pays for: a plate no row takes a part from needs no price, weight or time. */
  charged: ReadonlySet<number>;
  slotMatches: Record<number, SlotMatchView[]>;
  snapshots: PlateSnapshot[];
  /** The printer selected in OrcaSlicer, and the one each plate (by index) is priced with. */
  printer: PlatePrinter;
  printers: Record<number, PlatePrinter>;
  quoteInput: QuoteInput; result: QuoteResult; selected: ChannelQuote | null;
  /** The print time of one unit of each row and of one piece of each of its parts, and what they take of a printer's day. */
  days: ReadonlyMap<string, RowDays>;
  notCounted: NotCounted[]; skippedChannels: ChannelDef[];
  fieldErrors: Record<string, string>;
};

export const safeDigits = (currency: string): number => {
  try { return currencyDigits(currency); } catch { return 2; }
};
/** Hundredths of an hour, to seconds. */
const HOUR_S = 36;
const hoursOf = (w: Defaults["workday"]): Workday => ({ attendedS: w.attended * HOUR_S, unattendedS: w.unattended * HOUR_S });
/** The cost defaults a saved quote was priced with, read back from its frozen engine input (exact for every Defaults key).
 *  `workday`: the hours to show for a quote that does not say its own; they are not in its prices. */
export function defaultsFromInput(input: QuoteInput, digits: number, workday: Defaults["workday"] = WORKDAY): Defaults {
  const c = input.costs;
  const e4 = c.kwhE4 === 0 ? null : decimalString(c.kwhE4, digits + 2).replace(/\.?0+$/, "");
  const ship = input.shipping.mode === "customer" && input.shipping.minor === 0 ? { mode: "none" as const, minor: 0 } : input.shipping;
  return {
    energyPerKwh: e4, failureBp: c.failure.bp,
    maintenancePerHourMinor: c.maintenancePerHourCents, fixedPerPrintHourMinor: c.fixedCostPerPrintHourCents,
    laborPerHourMinor: c.labor.perHourCents === 0 ? null : c.labor.perHourCents, laborMinutes: c.labor.minutes, setupMinutes: input.setup.minutes,
    targetMarginBp: input.targetMarginBp, pretty: input.pretty, minOrderMinor: input.minOrderMinor,
    ...(input.targetMarkupBp === undefined ? {} : { targetMarkupBp: input.targetMarkupBp }),
    dailyProfitMinor: input.day?.goalMinor ?? 0,
    workday: input.day ? { attended: Math.round(input.day.attendedS / HOUR_S), unattended: Math.round(input.day.unattendedS / HOUR_S) } : { ...workday },
    shipping: ship, discountTiers: input.discountTiers.map((t) => ({ ...t })), tax: { ...(input.tax ?? NO_TAX) },
  };
}
/** Keys of `value` that differ from `base` (what a draft stores as overrides). */
export function defaultsDiff(value: Defaults, base: Defaults): Draft["overrides"] {
  const o: Record<string, unknown> = {};
  const noTax = !value.tax.bp && !base.tax.bp; // two ways of charging none are no difference
  for (const k of Object.keys(value) as (keyof Defaults)[]) if (!(k === "tax" && noTax) && JSON.stringify(value[k]) !== JSON.stringify(base[k])) o[k] = value[k];
  if (base.targetMarkupBp !== undefined && value.targetMarkupBp === undefined) o.targetMarkupBp = markupTarget(value);
  return o as Draft["overrides"];
}
/** Draft overrides win over the defaults (§7.2). */
export const effectiveDefaults = (d: Defaults, overrides: Draft["overrides"]): Defaults => ({ ...d, ...overrides });

export function slotKey(source: SlotMatchView["source"], filamentId: number | null, spoolId: number | null, preset: string, pricePerKg: number | null = null): string {
  if (source === "manual") return `manual:${preset}`;
  // each plate carries the preset price it was sliced with: plates sliced before and after a price change are two lines, not a conflict
  if (source === "preset") return pricePerKg === null ? `preset:${preset}` : `preset:${preset}@${pricePerKg}`;
  if (source === "none" || filamentId === null) return `none:${preset}`;
  return `sm:${filamentId}:${spoolId ?? 0}`;
}

/** Where a slot's spool pick is kept: per printer preset and slot number (several slots often share one filament preset). */
export const slotSpoolKey = (printerPreset: string | null | undefined, n: number): string | null => (printerPreset ? `${printerPreset}#${n}` : null);

/** On the Orca preset price with no pick behind it: what the hint and the Pick spool shortcut are for. */
export const isFallback = (m: Pick<SlotMatchView, "priceSource" | "source">): boolean => m.priceSource === "preset" && m.source !== "assigned" && m.source !== "override";

/** The slot's pick, unless it was made for another filament preset (the slot was reloaded with something else). No printer preset, no picks. */
export function slotSpoolFor(slotSpools: Readonly<Record<string, SlotSpool>> | undefined, key: string | null, preset: string): SlotSpool | undefined {
  const p = key !== null && slotSpools && Object.prototype.hasOwnProperty.call(slotSpools, key) ? slotSpools[key] : undefined;
  return p && (p.preset === undefined || p.preset === preset) ? p : undefined;
}
/** Picks whose spool (or filament) Spoolman deleted; an archived spool's pick is kept (unarchiving brings it back). Only call with loaded Spoolman data. */
export function pruneSlotSpools(
  slotSpools: Readonly<Record<string, SlotSpool>>,
  data: { filaments: readonly { id: number }[]; spools: readonly { id: number; archived: boolean }[] },
): Record<string, SlotSpool> {
  const picks = Object.entries(slotSpools);
  if (!picks.length || (!data.filaments.length && !data.spools.length)) return { ...slotSpools }; // an empty answer (a fresh or restoring server) is no proof
  const ok = (p: SlotSpool) => (p.spoolId === undefined ? data.filaments.some((f) => f.id === p.filamentId) : data.spools.some((s) => s.id === p.spoolId));
  return Object.fromEntries(picks.filter(([, p]) => ok(p)));
}

export function manualOf(slot: HostSlot, settings: Settings, currency: string): number | undefined {
  if (!slot.preset.trim()) return slot.manual?.currency === currency ? slot.manual.minor : undefined;
  return Object.prototype.hasOwnProperty.call(settings.manualPrices, slot.preset) ? settings.manualPrices[slot.preset] : undefined;
}

export function pickOf(slot: HostSlot, settings: Settings, host: HostInfo): SlotSpool | undefined {
  return slot.preset.trim() ? slotSpoolFor(settings.slotSpools, slotSpoolKey(host.printerPreset, slot.n), slot.preset)
    : sameServer(slot.pick?.server, settings.spoolman.url) ? slot.pick : undefined;
}

function viewOf(plateIndex: number, slot: HostSlot, i: DeriveInput, row: number, digits: number): SlotMatchView {
  // Spooler's preset links name ids on its own Spoolman: on another server they would point at unrelated filaments.
  const spooler = sameServer(i.spooler?.url, i.settings.spoolman.url) ? i.spooler : null;
  const assigned = pickOf(slot, i.settings, i.host);
  const m = matchSlot(
    { n: slot.n, preset: slot.preset, costPerKg: slot.costPerKg, notes: slot.notes, material: slot.material, color: slot.color },
    {
      filaments: i.spoolman.filaments, spools: i.spoolman.spools, overrides: i.settings.slotOverrides,
      spoolerPresetToFilament: spooler?.presetToFilament ?? {}, spoolerPresetToSpool: spooler?.presetToSpool ?? {},
      assigned,
    },
  );
  const manual = manualOf(slot, i.settings, i.currency);
  // Spoolman's own price wins; a match that found no Spoolman price is priced like an unmatched slot (typed, then preset).
  const fromSpoolman = m.priceSource === "spool" || m.priceSource === "filament";
  if (!fromSpoolman && typeof manual === "number" && manual > 0) {
    const pricePerKg = manual / 10 ** digits;
    const key = slot.preset.trim() ? slotKey("manual", null, null, slot.preset) : `local:${plateIndex}:${row}`;
    return { plateIndex, slot, key, source: "manual", filamentId: m.filamentId, spoolId: m.spoolId, pricePerKg, priceSource: "manual", spoolPinned: m.spoolPinned };
  }
  // The engine merges slots by key and needs one price per key: a preset-priced match is keyed by its preset, not the filament.
  const keySource = fromSpoolman ? m.source : m.priceSource === "preset" ? "preset" : "none";
  const f = fromSpoolman && i.spoolman.filaments.find((x) => x.id === m.filamentId);
  const spool = m.priceSource === "spool" ? i.spoolman.spools.find((x) => x.id === m.spoolId) : undefined;
  const rate = f ? inventoryRate(f, spool, digits) : materialRate(m.pricePerKg, 1000, digits);
  return { plateIndex, slot, key: slotKey(keySource, m.filamentId, m.spoolId, slot.preset, m.pricePerKg), source: m.source, filamentId: m.filamentId, spoolId: m.spoolId,
    pricePerKg: rate ? minorPerKg(rate) / 10 ** digits : null, rate: rate ?? undefined, priceSource: m.priceSource, spoolPinned: m.spoolPinned,
    ...(assigned && m.source !== "assigned" && i.spoolman.filaments.length
      ? { pickGone: assigned.spoolId === undefined ? { kind: "filament" as const, id: assigned.filamentId } : { kind: "spool" as const, id: assigned.spoolId } } : {}) };
}

const toQuoteSlot = (v: SlotMatchView, digits: number): QuoteSlot => ({
  n: v.slot.n, label: v.slot.preset, key: v.key,
  gramsMg: v.slot.grams === null ? 0 : Math.round(v.slot.grams * 1000),
  pricePerKgMinor: v.rate ? minorPerKg(v.rate) : v.pricePerKg === null ? 0 : Math.round(v.pricePerKg * 10 ** digits),
  // A reduced denominator dividing 1 kg needs no extra snapshot data: the integer price/kg is already exact.
  ...(v.rate && 1_000_000 % v.rate.mg !== 0 ? { rate: v.rate } : {}),
});

/** Stock is live, even when price is frozen. A spool id alone does not say whether stock was pinned. */
function verifiedStock(s: Pick<PlateSnapshot["slots"][number], "filamentId" | "spoolId" | "spoolPinned">, i: DeriveInput): boolean {
  if (s.spoolPinned === undefined || !i.spoolman.filaments.some((f) => f.id === s.filamentId)) return false;
  const stock = i.spoolman.spools.filter((r) => !r.archived && r.filamentId === s.filamentId && (!s.spoolPinned || r.id === s.spoolId));
  return stock.length > 0 && stock.every((r) => Number.isFinite(r.remainingWeight));
}

/** Frozen plates (saved quote): the snapshot already holds engine slots; make render views from them. */
function frozenViews(p: PlateSnapshot, digits: number, i: DeriveInput, server: string | undefined): SlotMatchView[] {
  const gaps = snapshotGaps(p);
  const connected = i.inventoryReady !== false && !!server && p.server === server;
  const unknown = (kind: "grams" | "price", n: number) => gaps.some((g) => g.kind === kind && "slot" in g && g.slot === n);
  return p.slots.map((s) => ({
    plateIndex: p.index,
    // an unknown weight or price stays null (never 0 g / free) so reopening and duplicating cannot turn it into a number
    slot: { n: s.n, preset: s.label, grams: unknown("grams", s.n) ? null : s.gramsMg / 1000, color: s.color, costPerKg: null, notes: "", material: s.material ?? null },
    key: s.key, source: s.source, filamentId: s.filamentId ?? null, spoolId: s.spoolId ?? null, spoolPinned: s.spoolPinned,
    stockUnverified: s.filamentId != null && (!connected || !verifiedStock(s, i)),
    pricePerKg: unknown("price", s.n) ? null : s.pricePerKgMinor / 10 ** digits, rate: s.rate,
    priceSource: s.priceSource ?? (s.source === "manual" || s.source === "preset" ? s.source : null),
  }));
}

function channelsFor(i: DeriveInput, selectedId: string): { list: QuoteChannel[]; skipped: ChannelDef[] } {
  const wanted = new Set([...i.settings.comparedChannelIds, selectedId]);
  const list: QuoteChannel[] = [];
  const skipped: ChannelDef[] = [];
  for (const def of i.settings.channels.filter((c) => wanted.has(c.id))) {
    const r = toChannelInput(def);
    if (r.ok) list.push({ ...r.input, id: def.id, name: def.name });
    else skipped.push(def);
  }
  return { list, skipped };
}

const shippingOf = (s: Defaults["shipping"]): QuoteInput["shipping"] => (s.mode === "absorbed" ? { mode: "absorbed", minor: s.minor } : { mode: "customer", minor: s.mode === "none" ? 0 : s.minor });

function costsOf(i: DeriveInput, d: Defaults, digits: number, machine: QuoteMachine): QuoteInput["costs"] {
  return {
    machine,
    kwhE4: (d.energyPerKwh === null ? null : kwhE4(d.energyPerKwh, digits)) ?? 0,
    failure: { bp: d.failureBp, ...failureRuleOf(i.draft) },
    // a printer with a price and a lifetime always charges its wear; a quote saved with wear switched off stays so
    depreciationEnabled: i.draft.frozenInput?.costs.depreciationEnabled ?? true,
    maintenancePerHourCents: d.maintenancePerHourMinor,
    labor: { perHourCents: d.laborPerHourMinor ?? 0, minutes: d.laborMinutes },
    fixedCostPerPrintHourCents: d.fixedPerPrintHourMinor,
  };
}

function notCountedOf(q: QuoteInput, d: Defaults, snapshots: readonly PlateSnapshot[], fi: QuoteInput | null, charged: ReadonlySet<number>): NotCounted[] {
  const out: NotCounted[] = [];
  // A saved quote cannot tell "not set" from an explicit 0, so it raises no energy or labor flag; its wear flag reads its own frozen printers.
  if (!fi && d.energyPerKwh === null) out.push({ kind: "energy" });
  if (!fi && d.laborPerHourMinor === null) out.push({ kind: "labor" });
  const paid = q.plates.filter((p) => charged.has(p.index)).map((p) => p.machine ?? q.costs.machine);
  if (q.costs.depreciationEnabled && !(paid.length ? paid : [q.costs.machine]).every(hasWear)) out.push({ kind: "wear" });
  for (const sp of snapshots) {
    if (!charged.has(sp.index)) continue;
    for (const g of snapshotGaps(sp)) { // an unpriced slot is its own flag (slotsWithoutPrice)
      if (g.kind === "grams") out.push({ kind: "grams", plate: g.plate, slot: g.slot });
      else if (g.kind === "time" || g.kind === "consumption") out.push({ kind: g.kind, plate: g.plate });
    }
  }
  return out;
}

export function deriveQuote(i: DeriveInput): Derived {
  const digits = safeDigits(i.currency);
  const fi = i.draft.frozenInput ?? null; // a saved quote is open: its own numbers, not today's settings
  const defaults = effectiveDefaults(i.draft.frozenDefaults ?? i.settings.defaults, i.draft.overrides);
  const frozen = i.draft.frozenPlates;
  const server = inventoryServer(i.settings.spoolman.url);
  const slotMatches: Record<number, SlotMatchView[]> = {};
  const qPlates: QuotePlate[] = [];
  const snapshots: PlateSnapshot[] = [];
  const byPlates = !!i.draft.byPlates;
  // By items a plate is one print of it: how many are printed follows from what is ordered.
  const ctl = (idx: number) => { const c = i.draft.plates[idx] ?? { include: true, copies: 1 }; return { include: c.include, copies: byPlates ? c.copies : 1 }; };
  const counted: RowPlate[] = [];
  /** The plate's parts for its snapshot and, without their names, for the engine. */
  const partsOf = (p: HostPlate | PlateSnapshot): { snap: Pick<PlateSnapshot, "parts">; quote: Pick<QuotePlate, "parts"> } => {
    const parts = byPlates ? countedParts(p) : plateParts(p, i.draft.plates[p.index]);
    if (!parts) return { snap: {}, quote: {} };
    counted.push({ index: p.index, include: ctl(p.index).include, manual: "slicedAt" in p ? p.source === "manual" : !!p.manual, parts });
    return { snap: { parts }, quote: { parts: parts.map(({ key, pieces, volume }) => ({ key, pieces, volume, ...((i.draft.full?.[key] ?? 0) > pieces ? { full: i.draft.full![key]! } : {}) })) } };
  };

  if (frozen) {
    for (const p of frozen) {
      slotMatches[p.index] = frozenViews(p, digits, i, server);
      const parts = partsOf(p);
      qPlates.push({ index: p.index, name: p.name ?? undefined, seconds: p.seconds, include: ctl(p.index).include, copies: ctl(p.index).copies,
        slots: p.slots.map(({ n, label, key, gramsMg, pricePerKgMinor, rate }) => ({ n, label, key, gramsMg, pricePerKgMinor, ...(rate ? { rate } : {}) })), ...parts.quote, // same key order as toQuoteSlot
        ...(fi && p.machine ? { machine: p.machine } : {}) });
      snapshots.push(parts.snap.parts && JSON.stringify(parts.snap.parts) !== JSON.stringify(p.parts) ? { ...p, ...parts.snap } : p);
    }
  } else {
    for (const p of i.plates) {
      const views = p.slots.map((s, row) => {
        const v = viewOf(p.index, s, i, row, digits);
        return v.filamentId !== null && (i.inventoryReady === false || !verifiedStock(v, i)) ? { ...v, stockUnverified: true } : v;
      });
      slotMatches[p.index] = views;
      const slots = views.map((v) => toQuoteSlot(v, digits));
      const seconds = p.seconds ?? 0, parts = partsOf(p);
      qPlates.push({ index: p.index, name: p.name ?? undefined, seconds, include: ctl(p.index).include, copies: ctl(p.index).copies, slots, ...parts.quote });
      snapshots.push({
        index: p.index, name: p.name, seconds, secondsKnown: p.seconds !== null, consumption: p.consumption ?? (p.slots.length ? "known" : "missing"),
        ...(p.source === "manual" ? { manual: true } : {}), ...(typeof p.bedTemp === "number" ? { bedTemp: p.bedTemp } : {}), ...parts.snap,
        ...(server && views.some((v) => v.filamentId !== null) ? { server } : {}),
        slots: slots.map((s, k) => {
          const v = views[k]!;
          return { ...s, color: v.slot.color, material: v.slot.material, source: v.source, priceSource: v.priceSource,
            filamentId: v.filamentId, spoolId: v.spoolId, spoolPinned: v.spoolPinned,
            gramsKnown: v.slot.grams !== null, priceKnown: v.pricePerKg !== null };
        }),
      });
    }
  }

  // Each plate pays for the printer it was sliced for. The quote's own is the first plate's; a plate on another one says so.
  const printer = selectedPrinter(i), printers: Record<number, PlatePrinter> = {};
  if (fi) for (const p of snapshots) printers[p.index] = frozenPrinter(p.machine ?? fi.costs.machine, p.printer);
  else for (const p of frozen ?? i.plates) printers[p.index] = byPlates ? printer : platePrinter(i, p, i.draft.plates[p.index]); // a quote from before items has one printer
  const first = qPlates.find((p) => p.include) ?? qPlates[0];
  const machine = fi ? fi.costs.machine : machineOf(first ? printers[first.index]! : printer);
  if (!fi && !byPlates) {
    qPlates.forEach((q, k) => {
      const { machine: _was, ...snap } = snapshots[k]!, on = printers[q.index]!, own = machineOf(on), more = sameMachine(own, machine) ? {} : { machine: own };
      Object.assign(q, more);
      snapshots[k] = { ...snap, ...(on.name ? { printer: { id: on.id, name: on.name, model: (frozen ?? i.plates)[k]!.printer?.model ?? null } } : {}), ...more };
    });
  }

  const have = fi ? fi.channels : i.settings.channels;
  const known = (id: string) => have.some((c) => c.id === id);
  const selectedChannelId = known(i.draft.channelId) ? i.draft.channelId : !fi && known(i.settings.defaultChannelId) ? i.settings.defaultChannelId : (have[0]?.id ?? "");
  const { list, skipped } = fi ? { list: fi.channels, skipped: [] as ChannelDef[] } : channelsFor(i, selectedChannelId);
  const labor = setupRate(defaults);
  const items = byPlates ? null : quoteRows(counted, i.draft, i.settings.quoteStart ?? "product");

  // The day is in the quote when it sets its prices or was changed for it. Else nothing is: older quotes stay as saved.
  const hours = hoursOf(defaults.workday), day = items && (defaults.dailyProfitMinor > 0 || fi?.day || i.draft.overrides.workday) ? { day: { ...hours, goalMinor: defaults.dailyProfitMinor } } : {};

  const quoteInput: QuoteInput = {
    ...calculationOf(i.draft),
    plates: qPlates,
    ...(items ? { mode: "items" as const, items: toItems(items.rows), unitsPerSet: 1, quantity: 1 } : { unitsPerSet: i.draft.unitsPerSet, quantity: i.draft.quantity }),
    costs: costsOf(i, defaults, digits, machine),
    setup: { ratePerHourMinor: labor, minutes: defaults.setupMinutes },
    extras: i.draft.extras, shipping: shippingOf(defaults.shipping),
    channels: list, targetMarginBp: defaults.targetMarkupBp === undefined ? defaults.targetMarginBp : marginOf(defaults.targetMarkupBp),
    ...(defaults.targetMarkupBp === undefined ? {} : { targetMarkupBp: defaults.targetMarkupBp }),
    discountTiers: i.draft.discountTiers,
    pretty: defaults.pretty, minOrderMinor: defaults.minOrderMinor,
    ...day,
    ...(defaults.tax.bp > 0 ? { tax: { ...defaults.tax, name: defaults.tax.name.trim() } } : {}), // none leaves no trace: older quotes stay as saved
  };
  const result = run(quoteInput), charged = pricedPlates(quoteInput);
  return {
    digits, defaults, selectedChannelId, items, charged, slotMatches, snapshots, printer, printers, quoteInput, result, days: result.ok && items ? itemDays(quoteInput, hours) : new Map(),
    selected: result.ok ? (result.channels.find((c) => c.id === selectedChannelId) ?? null) : null,
    notCounted: notCountedOf(quoteInput, defaults, snapshots, fi, charged), skippedChannels: skipped,
    fieldErrors: result.ok ? {} : Object.fromEntries(result.problems.map((p) => [p.path, p.code])),
  };
}

/** Only new drafts default to today's calculation. A saved input keeps the version it was saved with, unstamped (version 1) included. */
export function calculationOf(draft: Draft): NonNullable<Draft["calculation"]> {
  const { calc } = draft.frozenInput ?? draft.calculation ?? { calc: CALC_VERSION };
  return calc === undefined ? {} : { calc };
}
/** How this draft charges failures: a quote from before calc 9 keeps the choice it was saved with, until it is repriced. */
export function failureRuleOf(draft: Draft): FailureRule {
  if ((calculationOf(draft).calc ?? LEGACY_CALC) >= FAILURE_RATE_CALC) return { ...RATE_ON_COST };
  const { mode, includesMachine } = draft.frozenInput?.costs.failure ?? draft.calculation?.failure ?? { mode: "expected_waste", includesMachine: false };
  return { mode, includesMachine };
}
/** The calculation a draft goes on with once its saved input is let go. */
export const keptCalculation = (draft: Draft): NonNullable<Draft["calculation"]> => ({ ...calculationOf(draft), failure: failureRuleOf(draft) });

/** What the panels see when deriving the quote itself threw (a corrupted value somewhere): an error state, never a blank price. */
export function failedDerive(currency: string, draft: Draft, defaults: Defaults): Derived {
  const quoteInput = { plates: [], quantity: draft.quantity, costs: {}, setup: { ratePerHourMinor: 0, minutes: 0 }, extras: [], shipping: { mode: "customer", minor: 0 }, channels: [], targetMarginBp: 0, discountTiers: [], pretty: "none", minOrderMinor: 0 } as unknown as QuoteInput;
  return {
    digits: safeDigits(currency), defaults, selectedChannelId: "", items: null, charged: new Set(), slotMatches: {}, snapshots: [], printer: { watts: 0, source: "default", match: null, id: null, name: "", model: null, acquisitionMinor: null, lifetimeHours: null, hotWatts: null, coldBedBp: 0, power: { watts: 0, hot: false, cold: false, materials: [] } } as unknown as Derived["printer"], printers: {},
    quoteInput, result: { ok: false, problems: [{ code: "invalid_option", path: "settings" }] }, days: new Map(), selected: null, notCounted: [], skippedChannels: [], fieldErrors: { settings: "invalid_option" },
  };
}

const setupRate = (x: Defaults): number => x.laborPerHourMinor ?? 0; // setup is charged at the labor rate

function run(input: QuoteInput): QuoteResult {
  try {
    return draftEstimate(input);
  } catch {
    return { ok: false, problems: [{ code: "engine_range", path: "" }] };
  }
}
