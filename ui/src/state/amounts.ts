// The amounts on the calculator page. "Hide decimals" (Settings.ui.wholeAmounts) rounds what they show, never what is worked out. What
// leaves the page or has to be exact goes through format.ts as always: the quote sheet, the CSV, saved quotes, warnings and the fields.
import { money, wholeMoney } from "../format";
import { currency, digits, locale, patchSettings, store } from "./store";

/** Only a currency with decimals has any to hide. */
export const canHideDecimals = (): boolean => digits.value > 0;
export const hidesDecimals = (): boolean => store.settings.ui.wholeAmounts === true;
export const hideDecimals = (on: boolean): void => patchSettings((s) => ({ ui: { ...s.ui, wholeAmounts: on } }));

/** To the last cent, whatever the page shows. */
export const exactAmount = (minor: number): string => money(minor, currency.value, locale.value);
export const amount = (minor: number): string => (hidesDecimals() ? wholeMoney(minor, currency.value, locale.value) : exactAmount(minor));
