// The flags under the hero price, as plain data in the spec's order (docs/ux.md §6.12): bad first, then info.
import { LEGACY_CALC, MARKUP_CALC, PRECISE_CALC, plateRisk, type ChannelOk, type QuoteInput } from "../../engine/quote";
import { grams } from "../../format";
import { intlLocale, t } from "../../i18n";
import type { FilamentShort } from "../../state/extrasDemand";
import { itemLabels } from "../../itemLabels";
import { isFallback, type Derived } from "../../state/derive";
import { hasWear } from "../../state/printers";
import { lostExtras } from "../../state/items";
import { markupTarget } from "../../state/markup";
import { taxName, taxRate } from "../../state/tax";
import { presetName } from "../plates/slots";

export type FlagTone = "bad" | "info";
export type FlagAction = { label: string; kind: "spool" | "set" | "fees" | "printer"; plate?: number; slot?: number; item?: "energy" | "labor" | "wear"; model?: string };
export type Flag = { id: string; tone: FlagTone; text: string; action?: FlagAction };
export type FlagFmt = { m: (minor: number) => string; pct: (bp: number) => string };

/** Slots of the plates the quote pays for with no price per kg (they count as 0). */
export function slotsWithoutPrice(d: Derived): { plate: number; n: number; preset: string }[] {
  const out: { plate: number; n: number; preset: string }[] = [];
  for (const p of d.quoteInput.plates) {
    if (!d.charged.has(p.index)) continue;
    for (const v of d.slotMatches[p.index] ?? []) if (v.pricePerKg === null) out.push({ plate: p.index, n: v.slot.n, preset: v.slot.preset });
  }
  return out;
}

/** "Under target" in the terms the quote was priced with: markup on cost (calc 3), else margin on the price. */
export function belowTargetText(sel: ChannelOk, input: Pick<QuoteInput, "calc" | "targetMarginBp" | "targetMarkupBp">, pct: (bp: number) => string): string {
  if ((input.calc ?? LEGACY_CALC) >= MARKUP_CALC && sel.markupBp !== null) return t("flag.belowMarkup", { markup: pct(sel.markupBp), target: pct(markupTarget(input)) });
  return t("flag.belowTarget", { margin: pct(sel.marginBp), target: pct(input.targetMarginBp) });
}

const itemText = (c: Derived["notCounted"][number]): string =>
  c.kind === "time" ? t("notCounted.time", { n: c.plate })
    : c.kind === "consumption" ? t("notCounted.consumption", { n: c.plate })
      : c.kind === "grams" ? t("notCounted.grams", { slot: c.slot, n: c.plate })
        : t(`notCounted.${c.kind}`);

export function buildFlags(d: Derived, f: FlagFmt, opts: { invalid?: boolean; currencyFrom?: string | null; short?: readonly FilamentShort[]; spoolman?: boolean; frozen?: boolean; /** An open quote as it was saved: its printers are the ones it was priced with. */ priced?: boolean; title?: string }): Flag[] {
  const bad: Flag[] = [];
  const info: Flag[] = [];
  const sel = d.selected && d.selected.ok ? d.selected : null;
  const includedIdx = d.charged;
  const risk = plateRisk(d.quoteInput);
  if (risk > 9500) {
    const rate = new Intl.NumberFormat(intlLocale(), { style: "percent", maximumFractionDigits: 2 }).format(risk / 10000);
    const capped = (d.quoteInput.calc ?? LEGACY_CALC) < PRECISE_CALC;
    bad.push({ id: "plateRisk", tone: "bad", text: t(capped ? "flag.plateCapped" : "flag.plateRisk", { rate }) });
  }

  for (const s of slotsWithoutPrice(d)) {
    bad.push({ id: `slotNoPrice-${s.plate}-${s.n}`, tone: "bad", text: presetName(s.preset) ? t("flag.slotNoPrice", { n: s.n, preset: presetName(s.preset) }) : t("flag.slotNoPriceBare", { n: s.n }), ...(opts.frozen ? {} : { action: { label: t("flag.pickSpool"), kind: "spool" as const, plate: s.plate, slot: s.n } }) });
  }
  for (const e of d.items ? lostExtras(d.quoteInput.extras, d.items.rows) : []) bad.push({ id: `extraLost-${e.key}`, tone: "bad", text: t("flag.extraLost", { extra: e.label || t("field.extraName") }) });
  // by items the channel's row is the whole order: a loss or a missed target is named by the row it happens in
  const items = d.result.ok && d.result.items ? d.result.items : [], labels = itemLabels(items, opts.title ?? "");
  const parts = items.flatMap((p) => { const c = p.channels.find((x) => x.id === sel?.id); return c?.ok ? [{ row: p, name: labels.get(p.id)!, c }] : []; });
  const losing = parts.filter((p) => p.c.flags.belowBreakEven);
  if (sel && losing.length) bad.push({ id: "belowBreakEven", tone: "bad", text: t("flag.partsLoss", { channel: sel.name, parts: losing.map((p) => `${p.name} −${f.m(-p.c.profit)}`).join(", ") }) });
  else if (sel?.flags.belowBreakEven) bad.push({ id: "belowBreakEven", tone: "bad", text: t("flag.belowBreakEven", { channel: sel.name, amount: f.m(-sel.profit) }) });
  else if (sel?.flags.orderBelowBreakEven) bad.push({ id: "orderBelowBreakEven", tone: "bad", text: t("flag.orderBelowBreakEven", { amount: f.m(-sel.orderProfit) }) });

  // A printer that is not in the shop's list has no price or lifetime to count: it is named, with the button that adds it. A
  // listed one that lacks them goes with the rest below, to its field in the costs.
  const wear = d.notCounted.some((c) => c.kind === "wear"), fixed = !!opts.priced;
  const wearless = !wear ? [] : d.quoteInput.plates.filter((p) => includedIdx.has(p.index) && !hasWear(p.machine ?? d.quoteInput.costs.machine)).map((p) => d.printers[p.index]);
  const isUnlisted = (p: (typeof wearless)[number]): boolean => !!p && p.id === null && !!p.model;
  const unlisted = !fixed ? [...new Set(wearless.filter(isUnlisted).map((p) => p!.model!))] : [];
  for (const model of unlisted) info.push({ id: `printerUnlisted-${model}`, tone: "info", text: t("flag.printerUnlisted", { model }), action: { label: t("printers.addToList"), kind: "printer", model } });
  // With a price on screen, unknown time/weight/usage already has its own list under the actions (GapList): not said twice.
  const named = unlisted.length > 0 && wearless.every(isUnlisted);
  const counted = d.notCounted.filter((c) => (!sel || c.kind === "energy" || c.kind === "labor" || c.kind === "wear") && !(named && c.kind === "wear"));
  if (counted.length) {
    // Printer wear is set per listed printer; with none there is no field to go to, so no shortcut.
    const settable = counted.find((c) => c.kind === "energy" || c.kind === "labor" || (c.kind === "wear" && (fixed || wearless.some((p) => p && p.id !== null))));
    info.push({
      id: "notCounted", tone: "info", text: t("flag.notCounted", { items: counted.map(itemText).join(", ") }),
      ...(settable && (settable.kind === "energy" || settable.kind === "labor" || settable.kind === "wear") ? { action: { label: t("flag.set"), kind: "set" as const, item: settable.kind } } : {}),
    });
  }
  for (const c of d.skippedChannels) info.push({ id: `channelSkipped-${c.id}`, tone: "info", text: t("flag.channelSkipped", { channel: c.name }), action: { label: t("field.editChannelFees"), kind: "fees" } });

  if (opts.invalid || Object.values(d.fieldErrors).some((code) => !["no_plates", "no_items", "part_missing"].includes(code))) // these have their own hero sentence: no field is wrong
    info.push({ id: "fieldInvalid", tone: "info", text: t("flag.fieldInvalid") });

  if (sel) {
    const fl = sel.flags;
    if (fl.belowTarget && !fl.belowBreakEven && !fl.orderBelowBreakEven) {
      const worst = parts.filter((p) => p.c.flags.belowTarget).sort((a, b) => (a.c.markupBp ?? a.c.marginBp) - (b.c.markupBp ?? b.c.marginBp))[0];
      const days = worst?.row.markup.goal ? d.days.get(worst.row.id)?.unit?.days : undefined, goal = d.quoteInput.day?.goalMinor;
      // a row priced by the day's profit misses that; one with a markup of its own, its own
      info.push({ id: "belowTarget", tone: "info", text: worst && days && goal ? t("flag.belowDaily", { name: worst.name, amount: f.m(Math.round(worst.c.profit / days)), goal: f.m(goal) })
        : belowTargetText(worst?.c ?? sel, worst ? { ...d.quoteInput, targetMarkupBp: worst.row.markup.bp } : d.quoteInput, f.pct) });
    }
    if (fl.minimumApplied) info.push({ id: "minimum", tone: "info", text: t("flag.minimum", { amount: f.m(d.quoteInput.minOrderMinor) }) });
    if (fl.deadZoneJumped) {
      const zone = [...sel.deadZones].reverse().find((z) => z.untilCents < sel.price) ?? sel.deadZones[sel.deadZones.length - 1];
      if (zone) info.push({ id: "deadZone", tone: "info", text: t("flag.deadZone", { price: f.m(sel.price), from: f.m(zone.fromCents), until: f.m(zone.untilCents), channel: sel.name }) });
    }
    if (fl.discounted && !parts.length) { // by items, each row of the table says its own
      const tier = d.quoteInput.discountTiers.filter((x) => x.minQty <= d.quoteInput.quantity).reduce((best, x) => (x.minQty > best ? x.minQty : best), 0);
      info.push({ id: "discount", tone: "info", text: t("flag.discount", { pct: f.pct(sel.effectiveDiscountBp), q: tier }) });
    }
  }
  // The same rate in both places is most likely one tax typed twice: once out of the price, once on top of it.
  const tax = d.quoteInput.tax;
  if (sel && tax && d.quoteInput.channels.find((c) => c.id === sel.id)?.taxBp === tax.bp) {
    info.push({ id: "taxTwice", tone: "info", text: t("flag.taxTwice", { channel: sel.name, rate: taxRate(tax.bp, intlLocale()), tax: taxName(tax) }), ...(opts.frozen ? {} : { action: { label: t("field.editChannelFees"), kind: "fees" as const } }) });
  }
  if ([...includedIdx].some((idx) => d.slotMatches[idx]?.some((v) => v.stockUnverified))) {
    info.push({ id: "stockUnverified", tone: "info", text: t("flag.stockUnverified") });
  }
  for (const s of opts.short ?? []) {
    const filament = s.spoolId === undefined ? s.name : `${s.name} (${t("match.price.spool")})`;
    const text = t("flag.filamentShort", { filament, have: grams(s.haveG, intlLocale()), need: grams(s.needG, intlLocale()) });
    info.push({ id: s.spoolId === undefined ? `filamentShort-${s.filamentId}` : `spoolShort-${s.spoolId}`, tone: "info", text });
  }
  if (opts.currencyFrom) info.push({ id: "currencyMismatch", tone: "info", text: t("currency.mismatch", { old: opts.currencyFrom }), action: { label: t("nav.settings"), kind: "fees" } });
  // The Orca preset fallback: point at the first slot on it, so a spool can be picked from here.
  const fallback = [...includedIdx].sort((a, b) => a - b).flatMap((i) => (d.slotMatches[i] ?? []).filter(isFallback))[0];
  if (fallback) info.push({ id: "presetPrices", tone: "info", text: t("flag.presetPrices"), ...(opts.spoolman && !opts.frozen ? { action: { label: t("flag.pickSpool"), kind: "spool" as const, plate: fallback.plateIndex, slot: fallback.slot.n } } : {}) });
  return [...bad, ...info];
}
