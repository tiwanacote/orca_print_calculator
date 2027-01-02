// One exact, zero-overhead sale. Change one assumption at a time.
import { defaultSettings, newDraft } from "../src/state/defaults";
import { setPlates, store } from "../src/state/store";
import type { HostPlate, PrinterProfile } from "../src/state/types";
import { en, load } from "./priceKit";

export const plate = (grams = 100, costPerKg = 20): HostPlate => ({
  index: 0, name: null, seconds: 3600, stale: false, slicedAt: null, source: "slice", fileName: null,
  consumption: "known", slots: [{ n: 1, preset: "PETG", grams, costPerKg, notes: "", color: null, material: "PETG" }],
});
/** A printer whose wear is known and rounds to nothing (one minor unit over 200,000 h): with no price it would be reported as missing. */
export const noWear = (): PrinterProfile => ({ watts: null, acquisitionMinor: 1, lifetimeHours: 200_000 });
/** `byPlates`: priced as a quote saved before products (one quantity, pieces per run, copies). */
export function sale(currency = "USD", grams = 100, byPlates = false): void {
  load("presetPrices");
  en();
  store.host = { ...store.host, projectName: null };
  store.quotes = [];
  store.quarantined = [];
  store.preview = false;
  store.settings = defaultSettings(currency, "Direct");
  Object.assign(store.settings.defaults, { failureBp: 0, energyPerKwh: "0", laborMinutes: 0, laborPerHourMinor: 0, pretty: "none" });
  store.settings.printers[store.host.printerModel!] = noWear();
  store.draft = { ...newDraft(store.settings), ...(byPlates ? { byPlates } : {}) };
  setPlates([plate(grams)]);
}
