// What a row, or one part of a product, makes a day on one printer, as the Quote panel shows it. Read-only over the store. The profit
// is the one of the price as sold: after the channel's fees and tax, the rounding and any discount.
import { splitLargestRemainder } from "../../engine/quoteCosts";
import type { ChannelOk, DayUse, ItemRow, MarkupOf } from "../../engine/quote";
import { intlLocale } from "../../i18n";
import { numberFormat } from "../../engine/money";
import { derived, result } from "../../state/store";

/** `split`: the pieces of the day and those of the night; null for a product and for a part that shares its plate, whose night is
 *  not its own. `under`: the profit per day asked, when it makes less. `full`: the pieces a full plate takes and those on this one. */
export type DailyView = {
  markup: MarkupOf; perDay: number | null; units: number | null; hour: number | null; under: number | null;
  split: { day: number; night: number } | null; full: { now: number; held: number };
};

const rowOf = (id: string): ItemRow | undefined => (result.value.ok ? result.value.items?.find((x) => x.id === id) : undefined);
const soldOf = (row: ItemRow): ChannelOk | null => { const c = row.channels.find((x) => x.id === derived.value.selectedChannelId); return c?.ok ? c : null; };
/** How a price, or what the channel leaves of it, is shared by a row's parts and then its other costs: by what each costs and is asked to earn. */
export function priceWeights(row: ItemRow): number[] {
  const others = row.others.map((x) => x.share), more = row.asked ? splitLargestRemainder(row.asked.other, others) : [];
  return [...row.parts.map((p, k) => p.share + (row.asked?.parts[k] ?? 0)), ...others.map((x, k) => x + (more[k] ?? 0))];
}

const goalOf = (): number => derived.value.quoteInput.day?.goalMinor ?? 0;
/** `profit` and `price` are those of `n` units. A profit is short of the goal by a whole minor unit or it is not. */
function figures(use: DayUse | null | undefined, n: number, price: number, profit: number): Pick<DailyView, "perDay" | "units" | "hour" | "under"> {
  if (!use) return { perDay: null, units: null, hour: null, under: null };
  const days = use.days * n, goal = goalOf();
  return { perDay: Math.round(profit / days), units: 1 / use.days, hour: Math.round((price * 3600) / (use.seconds * n)), under: goal > 0 && profit < Math.floor(days * goal + 1e-6) ? goal : null };
}

export function dailyView(id: string, key?: string): DailyView | null {
  const row = rowOf(id), c = row ? soldOf(row) : null, days = derived.value.days.get(id);
  if (!row || !c || !days) return null;
  const k = key === undefined ? 0 : row.parts.findIndex((p) => p.key === key), part = row.parts[k];
  if (!part) return null;
  const one = days.parts.get(part.key), alone = key !== undefined || (row.parts.length === 1 && part.units === 1);
  const held = Math.max(...derived.value.quoteInput.plates.flatMap((p) => (p.include ? (p.parts ?? []).filter((x) => x.key === part.key) : [])).map((x) => x.pieces), 1);
  const full = derived.value.quoteInput.plates.flatMap((p) => (p.include ? (p.parts ?? []) : [])).find((x) => x.key === part.key && x.full)?.full ?? held;
  const attended = derived.value.defaults.workday.attended * 36;
  const split = alone && one && !part.mixed ? { day: attended / one.seconds, night: Math.max(0, 1 / one.days - attended / one.seconds) } : null;
  const shown = { split, full: { now: Math.max(full, held), held } };
  if (key === undefined) return { ...shown, markup: row.markup, ...figures(days.unit, 1, c.price, c.profit) };
  const weights = priceWeights(row), price = splitLargestRemainder(c.price, weights)[k]!, net = splitLargestRemainder(c.net, weights)[k]!;
  return { ...shown, markup: row.markup.parts[k]!, ...figures(one, part.units, price, net - part.share) };
}

/** The whole order's profit over the days one printer takes to print it. */
export function orderPerDay(profit: number): number | null {
  const items = result.value.ok ? result.value.items ?? [] : [];
  const days = items.reduce<number | null>((n, x) => { const u = derived.value.days.get(x.id)?.unit; return n !== null && u ? n + u.days * x.quantity : null; }, 0);
  return days ? Math.round(profit / days) : null;
}

/** "6.67", "34", "128": a rate says as much as it is worth reading. */
export const rate = (n: number): string => numberFormat(intlLocale(), { maximumFractionDigits: n < 10 ? 2 : n < 100 ? 1 : 0 }).format(n);
