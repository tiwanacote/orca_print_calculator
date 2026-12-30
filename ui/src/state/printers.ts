// The workshop's printers (Settings › Printers) and which of them a plate was printed on (docs/ux.md §5.1). Pure.
// OrcaSlicer says the model a plate was sliced for; the shop's list says what that printer costs to run.
import { runsHot } from "../engine/materialHeat";
import { resolveWatts, type ResolvedWatts } from "../engine/printerMatch";
import type { QuoteMachine } from "../engine/quote";
import { presetFor } from "./markup";
import type { HostInfo, HostPlate, PlateControl, PlateSnapshot, PrinterProfile, Settings } from "./types";

type Printers = Settings["printers"];
/** What it takes to work out a printer: the shop's list, the printer selected in OrcaSlicer and the currency. */
export type Shop = { settings: Pick<Settings, "printers">; host: Pick<HostInfo, "printerModel" | "printerVendor">; currency: string };
/** The power one plate is priced with: which of the printer's two (`hot`), whether its cold bed lowered it, and what it prints. */
export type PlatePower = { watts: number; hot: boolean; cold: boolean; materials: string[] };
/** `id`: its key in the shop's list; null = it is not there. `name`: what the user calls it, else its model ("" = nothing known).
 *  `watts`, `hotWatts` (null = the same) and `coldBedBp` are the printer's; `power` is what this plate uses of them. */
export type PlatePrinter = ResolvedWatts & {
  id: string | null; name: string; model: string | null; acquisitionMinor: number | null; lifetimeHours: number | null;
  hotWatts: number | null; coldBedBp: number; power: PlatePower;
};

/**
 * A printer price or lifetime the user cleared. null in a profile means "never set" (the starting value for the currency
 * applies; older files and a profile made by editing the watts hold null), so a cleared field is saved as 0, which prices
 * no wear either way (CALC-008).
 */
export const CLEARED = 0;
/** The value a printer price or lifetime field shows: empty when cleared, else the saved one, else the starting value. */
export const shownMachine = (saved: number | null | undefined, start: number | null | undefined): number | null =>
  saved === CLEARED ? null : saved ?? start ?? null;
/** What a printer price or lifetime field saves: a cleared field is CLEARED, never null (that would bring the starting value back). */
export const savedMachine = (v: number | null): number => v ?? CLEARED;

const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);
const plain = (s: string | null | undefined): string => (s ?? "").trim().toLowerCase();
const same = (a: string | null | undefined, b: string | null | undefined): boolean => plain(a) !== "" && plain(a) === plain(b);

/** The OrcaSlicer model of a listed printer. The profiles from before the list had names are kept under their model. */
export const modelOf = (id: string, p: PrinterProfile): string => p.model ?? id;
export const nameOf = (id: string, p: PrinterProfile): string => p.name?.trim() || modelOf(id, p);
export const newProfile = (): PrinterProfile => ({ watts: null, acquisitionMinor: null, lifetimeHours: null });

/** The listed printer of a model. Several of one model: always the same one, the others are picked by hand. */
export const findPrinter = (printers: Printers, model: string | null): string | null =>
  Object.keys(printers).sort().find((id) => same(modelOf(id, printers[id]!), model)) ?? null; // sorted: the file keeps no order

/**
 * The models to choose from for a printer of the list: the ones the user has in OrcaSlicer, the selected one first, and the ones
 * its plates were sliced for. Without those another printer of the list has: one entry stands for every machine of a model.
 */
export function modelChoices(printers: Printers, id: string, host: Pick<HostInfo, "printerModel" | "printerModels">, sliced: readonly string[]): string[] {
  const taken = Object.keys(printers).filter((k) => k !== id).map((k) => plain(modelOf(k, printers[k]!)));
  const seen = new Set(["", ...taken]);
  const all = [host.printerModel ?? "", ...(host.printerModels ?? []), ...sliced].filter((m) => !seen.has(plain(m)) && seen.add(plain(m)));
  return all.sort((a, b) => Number(same(b, host.printerModel)) - Number(same(a, host.printerModel)) || a.localeCompare(b));
}

/** A bed this cold or colder is a cold one: OrcaSlicer's cool plates ask 35 to 45 °C, the others 55 °C or more for PLA. */
export const COLD_BED_MAX = 45;
/** The most a cold bed may lower the power, in basis points. */
export const COLD_BED_BP_MAX = 9000;
/**
 * The power of a printer on a plate. One material that needs heat makes the plate a hot one. What a plate does not say changes
 * nothing: no material is priced like PLA, and a bed of unknown temperature is not a cold one.
 */
export function powerOf(p: Pick<PlatePrinter, "watts" | "hotWatts" | "coldBedBp">, plate?: HostPlate | PlateSnapshot): PlatePower {
  const materials = [...new Set((plate?.slots ?? []).map((s) => s.material?.trim() ?? "").filter(Boolean))];
  const hot = p.hotWatts !== null && materials.some(runsHot);
  const cold = p.coldBedBp > 0 && typeof plate?.bedTemp === "number" && plate.bedTemp <= COLD_BED_MAX;
  const watts = hot ? p.hotWatts! : p.watts;
  return { watts: cold ? Math.round((watts * (10000 - p.coldBedBp)) / 1000) / 10 : watts, hot, cold, materials };
}
const onPlate = (p: PlatePrinter, plate: HostPlate | PlateSnapshot): PlatePrinter => ({ ...p, power: powerOf(p, plate) });

function printerOf({ settings: { printers }, host, currency }: Shop, id: string | null, sliced: string | null): PlatePrinter {
  const p = id === null ? undefined : printers[id]!;
  const model = p ? modelOf(id!, p).trim() : sliced ?? "", name = p ? nameOf(id!, p) : model;
  const known = model || name; // a printer with no model yet is looked up by the name the user gave it
  const start = p ? presetFor(currency) : null; // a printer nobody listed has no price to assume: its wear is not counted, and the page says so
  const power = {
    ...resolveWatts(known, same(model, host.printerModel) ? host.printerVendor ?? undefined : undefined, p?.watts ? { [known]: { watts: p.watts } } : {}),
    hotWatts: p?.hotWatts && p.hotWatts > 0 ? p.hotWatts : null, coldBedBp: Math.min(Math.max(p?.coldBedBp ?? 0, 0), COLD_BED_BP_MAX),
  };
  return {
    ...power, power: powerOf(power),
    id, name, model: model || null, acquisitionMinor: shownMachine(p?.acquisitionMinor, start?.printerMinor), lifetimeHours: shownMachine(p?.lifetimeHours, start?.lifetimeHours),
  };
}

/** A printer of the shop's list, or null when it is not there. */
export const listedPrinter = (shop: Shop, id: string | null): PlatePrinter | null =>
  (id !== null && own(shop.settings.printers, id) ? printerOf(shop, id, null) : null);
/** The shop's printers by name. */
export const listPrinters = (shop: Shop): PlatePrinter[] =>
  Object.keys(shop.settings.printers).map((id) => listedPrinter(shop, id)!).sort((a, b) => a.name.localeCompare(b.name) || (a.id! < b.id! ? -1 : 1));

/** The printer selected in OrcaSlicer now. */
export const selectedPrinter = (shop: Shop): PlatePrinter => printerOf(shop, findPrinter(shop.settings.printers, shop.host.printerModel), shop.host.printerModel);

/** The model a plate was sliced for; "" = it does not say. A printer picked by hand holds while this stays the same. */
export const slicedFor = (p: HostPlate | PlateSnapshot): string => p.printer?.model ?? "";
/** The listed printer picked by hand on this plate, if the pick still holds. */
export const pickedPrinter = (printers: Printers, p: HostPlate | PlateSnapshot, c: PlateControl | undefined): string | null =>
  (c?.printer && c.printer.slice === slicedFor(p) && own(printers, c.printer.id) ? c.printer.id : null);

/**
 * The printer of a plate: the one picked by hand, else the one it was saved with, else the one its slice names. A plate that
 * does not say takes the printer selected in OrcaSlicer; one nobody sliced here takes the shop's only printer over one it does
 * not have.
 */
export function platePrinter(shop: Shop, p: HostPlate | PlateSnapshot, c?: PlateControl): PlatePrinter {
  const { printers } = shop.settings, sliced = slicedFor(p) || shop.host.printerModel;
  const was = "slicedAt" in p || !p.printer?.id || !own(printers, p.printer.id) ? null : p.printer.id;
  const id = pickedPrinter(printers, p, c) ?? was ?? findPrinter(printers, sliced);
  if (id === null && !slicedFor(p) && (!sliced || ("slicedAt" in p ? p.source === "manual" : p.manual))) {
    const [only, more] = Object.keys(printers);
    if (only !== undefined && more === undefined) return onPlate(printerOf(shop, only, sliced), p);
  }
  return onPlate(printerOf(shop, id, sliced), p);
}

/** The printer as the engine prices it. */
export const machineOf = (p: Pick<PlatePrinter, "power" | "acquisitionMinor" | "lifetimeHours">): QuoteMachine =>
  ({ wattsW10: Math.round(p.power.watts * 10), acquisitionCents: p.acquisitionMinor ?? 0, lifetimeHours: Math.round(p.lifetimeHours ?? 0) });
export const sameMachine = (a: QuoteMachine, b: QuoteMachine): boolean =>
  a.wattsW10 === b.wattsW10 && a.acquisitionCents === b.acquisitionCents && a.lifetimeHours === b.lifetimeHours;
export const hasWear = (m: QuoteMachine): boolean => m.acquisitionCents > 0 && m.lifetimeHours > 0;

/** A saved quote's plate: the printer it was priced with, whatever the shop's list says today. Its power is the one it used. */
export const frozenPrinter = (m: QuoteMachine, was: PlateSnapshot["printer"]): PlatePrinter => ({
  ...resolveWatts(was?.model ?? was?.name ?? "", undefined, {}), watts: m.wattsW10 / 10, source: "saved",
  hotWatts: null, coldBedBp: 0, power: powerOf({ watts: m.wattsW10 / 10, hotWatts: null, coldBedBp: 0 }),
  id: was?.id ?? null, name: was?.name ?? "", model: was?.model ?? null, acquisitionMinor: m.acquisitionCents || null, lifetimeHours: m.lifetimeHours || null,
});
