import { describe, expect, test } from "vitest";
import { deriveQuote, effectiveDefaults, type DeriveInput } from "../src/state/derive";
import { defaultSettings, keepPlateControls, mergeSettings, newDraft } from "../src/state/defaults";
import { HOST, plates, settings, withoutFilaments } from "../src/mock/fixtures";
import { buildScenario } from "../src/mock/scenarios";
import type { Draft, HostPlate, Settings } from "../src/state/types";

const input = (over: Partial<DeriveInput> = {}): DeriveInput => {
  const s = settings();
  return { settings: s, draft: newDraft(s), plates: plates(), host: HOST, currency: "BRL", ...over };
};

/** The fixture's printer, in the shop's list with nothing typed yet. */
const LISTED: Settings["printers"] = { "Snapmaker U1": { watts: null, acquisitionMinor: null, lifetimeHours: null } };

describe("deriveQuote: host plates to engine input", () => {
  test("ok fixture prices on the selected channel", () => {
    const d = deriveQuote(input());
    expect(d.result.ok).toBe(true);
    expect(d.selectedChannelId).toBe("store");
    expect(d.selected?.ok).toBe(true);
    expect(d.notCounted).toEqual([]);
    expect(d.digits).toBe(2);
  });
  test("the filaments chosen, keys, grams in mg and price per kg in minor units", () => {
    const d = deriveQuote(input());
    const [pla, petg] = d.slotMatches[0]!;
    expect([pla?.source, petg?.source]).toEqual(["list", "list"]);
    expect(pla?.key).toBe("fil:fil-white@9990");
    const q = d.quoteInput.plates[0]!;
    expect(q.seconds).toBe(8040);
    expect(q.slots[0]!.gramsMg).toBe(88000);
    expect(q.slots[0]!.pricePerKgMinor).toBe(Math.round((pla?.pricePerKg ?? 0) * 100));
    expect(q.slots[0]!.label).toBe("Generic PLA @U1");
  });
  test("costs: energy kWh to E4, watts to W10, printer profile, labor", () => {
    const c = deriveQuote(input()).quoteInput.costs;
    expect(c.kwhE4).toBe(9500); // 0.95 x 10^(2+2)
    expect(c.machine).toEqual({ wattsW10: 1200, acquisitionCents: 450000, lifetimeHours: 5000 });
    expect(c.labor).toEqual({ perHourCents: 3000, minutes: 10 });
    expect(c.depreciationEnabled).toBe(true);
  });
  test("JPY digits flow through money conversion", () => {
    const s = settings();
    const d = deriveQuote(input({ currency: "JPY", settings: { ...s, defaults: { ...s.defaults, energyPerKwh: "30" } } }));
    expect(d.digits).toBe(0);
    expect(d.quoteInput.costs.kwhE4).toBe(3000); // 30 yen x 10^(0+2)
  });
  test("saved watts win over the printer match; unknown model falls back to the match", () => {
    expect(deriveQuote(input()).printer).toMatchObject({ watts: 120, source: "saved", model: "Snapmaker U1" });
    const s = settings({ printers: {} });
    expect(deriveQuote(input({ settings: s })).printer.source).toBe("match");
  });
  test("shipping modes: none maps to customer 0", () => {
    const s = settings();
    const withShip = (shipping: Settings["defaults"]["shipping"]) => deriveQuote(input({ settings: { ...s, defaults: { ...s.defaults, shipping } } })).quoteInput.shipping;
    expect(withShip({ mode: "none", minor: 999 })).toEqual({ mode: "customer", minor: 0 });
    expect(withShip({ mode: "customer", minor: 2500 })).toEqual({ mode: "customer", minor: 2500 });
    expect(withShip({ mode: "absorbed", minor: 2500 })).toEqual({ mode: "absorbed", minor: 2500 });
  });
  test("draft overrides beat defaults and change the price", () => {
    const base = deriveQuote(input());
    const s = settings();
    const over = deriveQuote(input({ draft: { ...newDraft(s), overrides: { targetMarginBp: 5000 } } }));
    expect(effectiveDefaults(s.defaults, { targetMarginBp: 5000 }).targetMarginBp).toBe(5000);
    expect(over.quoteInput.targetMarginBp).toBe(5000);
    expect(over.selected?.ok && base.selected?.ok && over.selected.price > base.selected.price).toBe(true);
  });
  test("plate controls: excluded plate and copies reach the engine", () => {
    const s = settings();
    const draft: Draft = { ...newDraft(s), plates: { 1: { include: false, copies: 1 }, 0: { include: true, copies: 2 } } };
    const seen = (d: Draft) => deriveQuote(input({ draft: d })).quoteInput.plates.map((p) => [p.include, p.copies]);
    expect(seen({ ...draft, byPlates: true })).toEqual([[true, 2], [false, 1], [true, 1]]); // a quote from before products
    expect(seen(draft)).toEqual([[true, 1], [false, 1], [true, 1]]); // how often a plate is printed follows from what is ordered
  });
  test("a quote from before products keeps its runs: units per set 4 and quantity 10 gives 2 spare pieces", () => {
    const s = settings();
    const spares = (draft: Partial<Draft>) => { const r = deriveQuote(input({ draft: { ...newDraft(s), unitsPerSet: 4, quantity: 10, ...draft } })).result; return r.ok && r.sparePieces; };
    expect(spares({ byPlates: true })).toBe(2);
    expect(spares({})).toBe(0); // a new one charges what is ordered
  });
  test("compared channels plus the selected one are priced; invalid channels are skipped and reported", () => {
    const s = settings();
    const bad = { id: "bad", name: "Bad", taxBp: 9500, surchargeMinor: 0, tiers: [{ minMinor: 0, pctBp: 0, fixedMinor: 0, shippingMinor: 0 }] };
    const d = deriveQuote(input({ settings: { ...s, channels: [...s.channels, bad], comparedChannelIds: ["direct", "store", "bad"] } }));
    expect(d.quoteInput.channels.map((c) => c.id)).toEqual(["direct", "store"]);
    expect(d.skippedChannels.map((c) => c.id)).toEqual(["bad"]);
    expect(d.result.ok && d.result.channels).toHaveLength(2);
  });
  test("unknown draft channel falls back to the default channel", () => {
    const s = settings();
    expect(deriveQuote(input({ draft: { ...newDraft(s), channelId: "gone" } })).selectedChannelId).toBe("store");
  });
  test("impossible margin comes back as a channel problem, not a throw", () => {
    const { state } = buildScenario("impossible");
    const live = deriveQuote(input({ settings: state.settings! }));
    expect(live.selected).toMatchObject({ ok: true }); // calc 3: markup on cost after fees always has a price
    const s = state.settings!;
    const d = deriveQuote(input({ settings: s, draft: { ...newDraft(s), frozenInput: { ...live.quoteInput, calc: 2 }, frozenPlates: live.snapshots } }));
    expect(d.result.ok).toBe(true);
    expect(d.selected).toMatchObject({ ok: false, problem: "margin_impossible" });
  });
  test("no included plate gives a no_plates problem keyed by path", () => {
    const s = settings();
    const draft: Draft = { ...newDraft(s), plates: { 0: { include: false, copies: 1 }, 1: { include: false, copies: 1 }, 2: { include: false, copies: 1 } } };
    const d = deriveQuote(input({ draft }));
    expect(d.result.ok).toBe(false);
    expect(Object.values(d.fieldErrors)).toContain("no_plates");
  });
  test("out of range quantity is a field error, never a throw", () => {
    const s = settings();
    const d = deriveQuote(input({ draft: { ...newDraft(s), byPlates: true, quantity: 0 } }));
    expect(d.result.ok).toBe(false);
    expect(d.fieldErrors["quantity"]).toBe("quantity_min");
  });
});

describe("price sources and not-counted items", () => {
  test("no filaments and no general cost: preset prices, source preset", () => {
    const d = deriveQuote(input({ settings: withoutFilaments(settings()) }));
    expect(d.slotMatches[0]!.map((v) => v.source)).toEqual(["preset", "preset"]);
    expect(d.slotMatches[0]![0]!.key).toBe("preset:Generic PLA @U1@24");
    expect(d.quoteInput.plates[0]!.slots[0]!.pricePerKgMinor).toBe(2400);
  });
  test("one preset sliced at two prices on two plates is two lines, not a conflict", () => {
    const [a] = plates();
    const cheaper = { ...a!, index: 1, slots: a!.slots.map((s) => ({ ...s, costPerKg: (s.costPerKg ?? 0) / 2 })) };
    const d = deriveQuote(input({ plates: [a!, cheaper], settings: withoutFilaments(settings()) }));
    expect(d.result.ok).toBe(true);
    expect(d.slotMatches[0]![0]!.key).not.toBe(d.slotMatches[1]![0]!.key);
  });
  test("slot without any price: source none, counted as 0, and the engine still prices", () => {
    const { state } = buildScenario("unmatched");
    const d = deriveQuote(input({ plates: state.plates, settings: state.settings! }));
    const v = d.slotMatches[2]![0]!;
    expect(v.source).toBe("none");
    expect(v.key).toBe("none:House brand PLA");
    expect(d.quoteInput.plates[2]!.slots[0]!.pricePerKgMinor).toBe(0);
    expect(d.result.ok).toBe(true);
  });
  test("a price typed for a preset before there was a list goes before the general cost, never before a chosen filament", () => {
    const { state } = buildScenario("unmatched");
    const s = settings({ manualPrices: { "House brand PLA": 12345 } });
    const v = deriveQuote(input({ plates: state.plates, settings: s })).slotMatches[2]![0]!;
    expect(v).toMatchObject({ source: "manual", key: "manual:House brand PLA", pricePerKg: 123.45, priceSource: "manual" });
    const pla = deriveQuote(input({ settings: settings({ manualPrices: { "Generic PLA @U1": 1 } }) })).slotMatches[0]![0]!;
    expect(pla).toMatchObject({ source: "list", pricePerKg: 99.9 });
  });
  test("no built-in values: energy and labor are listed; a listed printer has the starting wear of a known currency", () => {
    const s = { ...defaultSettings("BRL", "Direct"), printers: LISTED };
    const d = deriveQuote(input({ settings: s, draft: newDraft(s) }));
    expect(d.notCounted.map((n) => n.kind)).toEqual(["energy", "labor"]);
    expect(deriveQuote(input({ settings: s, draft: newDraft(s), currency: "JPY" })).notCounted.map((n) => n.kind)).toEqual(["energy", "labor", "wear"]);
  });
  test("built-in values for BRL: nothing left out, printer R$5.000 over 5.000 h, 100% markup", () => {
    const s = defaultSettings(null, "Direct", "BRL");
    const d = deriveQuote(input({ settings: { ...s, printers: LISTED }, draft: newDraft(s) }));
    expect(d.notCounted).toEqual([]);
    expect(d.quoteInput.costs.machine).toMatchObject({ acquisitionCents: 500000, lifetimeHours: 5000 });
    expect([s.defaults.energyPerKwh, s.defaults.laborPerHourMinor, d.quoteInput.targetMarginBp]).toEqual(["0.95", 3000, 5000]);
  });
  test("wear is always counted: a settings file from when it could be switched off changes nothing", () => {
    const s = { ...defaultSettings(null, "Direct", "BRL"), printers: LISTED };
    const old = mergeSettings({ defaults: { ...s.defaults, depreciationEnabled: false }, printers: LISTED } as never, s);
    expect("depreciationEnabled" in old.defaults).toBe(false);
    const wear = (settings: typeof s) => { const r = deriveQuote(input({ settings, draft: newDraft(settings) })).result; return r.ok && r.lines.find((l) => l.id === "depreciation")!.perPiece; };
    expect(wear(old)).toBeGreaterThan(0);
    expect(wear(old)).toBe(wear(s));
  });
  test("unknown seconds and grams enter as 0 and are named, never silently zero", () => {
    const { state } = buildScenario("unknown");
    const d = deriveQuote(input({ plates: state.plates, host: state.host }));
    expect(d.quoteInput.plates[0]!.seconds).toBe(0);
    expect(d.quoteInput.plates[0]!.slots[1]!.gramsMg).toBe(0);
    expect(d.notCounted).toContainEqual({ kind: "time", plate: 1 });
    expect(d.notCounted).toContainEqual({ kind: "grams", plate: 1, slot: 2 });
  });
  test("excluded plates do not add not-counted items", () => {
    const { state } = buildScenario("unknown");
    const s = settings();
    const draft: Draft = { ...newDraft(s), plates: { 0: { include: false, copies: 1 } } };
    expect(deriveQuote(input({ plates: state.plates, host: state.host, draft })).notCounted.some((n) => n.kind === "time")).toBe(false);
  });
});

describe("frozen (saved) plates", () => {
  test("the snapshot, not live plates, feeds the engine", () => {
    const live = deriveQuote(input());
    const s = settings();
    const frozen: Draft = { ...newDraft(s), frozenPlates: live.snapshots };
    const d = deriveQuote(input({ draft: frozen, plates: [] as HostPlate[] }));
    expect(d.result.ok).toBe(true);
    expect(d.selected?.ok && live.selected?.ok && d.selected.price).toBe(live.selected?.ok ? live.selected.price : -1);
    expect(d.slotMatches[0]![0]!.slot.preset).toBe("Generic PLA @U1");
    expect(d.notCounted).toEqual([]);
  });
});

describe("helpers", () => {
  test("keepPlateControls drops vanished indices", () => {
    const s = settings();
    const d: Draft = { ...newDraft(s), plates: { 0: { include: false, copies: 3 }, 9: { include: true, copies: 1 } } };
    expect(keepPlateControls(d, plates())).toEqual({ 0: { include: false, copies: 3 } });
  });
  test("mergeSettings fills what an older file lacks and keeps channels valid", () => {
    const base = defaultSettings("USD", "Direct");
    const m = mergeSettings({ onboarded: true, defaults: { targetMarginBp: 4000 } as Settings["defaults"], defaultChannelId: "nope" }, base);
    expect(m.defaults.targetMarginBp).toBe(4000);
    expect(m.defaults.failureBp).toBe(500);
    expect(m.defaultChannelId).toBe("direct");
    expect(m.sheet.validityDays).toBe(15);
  });
  test("default settings: one zero-fee Direct channel, onboarding pending", () => {
    const s = defaultSettings(null, "Venda direta");
    expect(s.channels).toHaveLength(1);
    expect(s.channels[0]).toMatchObject({ id: "direct", name: "Venda direta" });
    expect(s.onboarded).toBe(false);
    expect(s.defaults.pretty).toBe("round");
  });
});

