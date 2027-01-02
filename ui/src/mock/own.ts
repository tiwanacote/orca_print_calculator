// Your own values on the dev page, whatever the `?state=`: `own.local.json` beside this file, which git ignores (docs/development.md).
// The scenarios keep theirs, because the tests are written on them.
import { safeDigits } from "../state/derive";
import type { Defaults, HostState, SpoolmanData } from "../state/types";

/** What the file may say; what it leaves out stays as the scenario has it. Amounts as Settings keeps them, `filamentPerKg` in whole units. */
export type OwnValues = {
  currency?: string; defaults?: Partial<Defaults>; defaultChannelId?: string;
  /** For every printer of the scenario that has a price. */
  printer?: { acquisitionMinor: number; lifetimeHours: number };
  /** The general cost of a kg, and the price of every sample filament that has one. */
  filamentPerKg?: number;
};

export function ownState(s: HostState, own: OwnValues): HostState {
  const { currency, filamentPerKg: perKg } = own, was = s.settings, minor = perKg === undefined ? null : Math.round(perKg * 10 ** safeDigits(currency ?? was?.currency ?? "USD"));
  return {
    ...s,
    plates: perKg === undefined ? s.plates : s.plates.map((p) => ({ ...p, slots: p.slots.map((x) => (x.costPerKg === null ? x : { ...x, costPerKg: perKg })) })),
    settings: was && {
      ...was, ...(currency ? { currency, defaultsCurrency: currency } : {}), ...(own.defaultChannelId ? { defaultChannelId: own.defaultChannelId } : {}),
      defaults: { ...was.defaults, ...(minor === null ? {} : { filamentPerKgMinor: minor }), ...own.defaults },
      filaments: minor === null ? was.filaments : was.filaments.map((f) => (f.minor === null ? f : { ...f, minor })),
      printers: Object.fromEntries(Object.entries(was.printers).map(([id, p]) => [id, own.printer && p.acquisitionMinor !== null ? { ...p, ...own.printer } : p])),
    },
    // only their currency: a saved quote keeps the numbers it was saved with
    quotes: currency && s.quotes ? s.quotes.map((q) => ({ ...q, currency })) : s.quotes,
  };
}

export function ownSpoolman(d: SpoolmanData, { currency, filamentPerKg: price }: OwnValues): SpoolmanData {
  const priced = <T extends { price: number | null }>(x: T): T => (price === undefined ? x : { ...x, price });
  return { currency: currency ?? d.currency, filaments: d.filaments.map(priced), spools: d.spools.map(priced) };
}
