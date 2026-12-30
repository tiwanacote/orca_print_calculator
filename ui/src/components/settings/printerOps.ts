// The workshop's printers: add, remove with Undo, and the window that edits one (docs/ux.md §5.3). Values save through patchPrinter.
import { ref } from "vue";
import { t } from "../../i18n";
import { newKey } from "../../ids";
import { modelOf, nameOf, newProfile, type Shop } from "../../state/printers";
import { liveCurrency, patchPricing, patchSettings, store } from "../../state/store";
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import { gotoSettings } from "../costs/shared";

/** The key of the printer whose window is open in Settings › Printers; null while closed. */
export const editingPrinter = ref<string | null>(null);
export const liveShop = (): Shop => ({ settings: store.settings, host: store.host, currency: liveCurrency.value });

function put(model: string, fromQuote: boolean): string {
  const taken = Object.prototype.hasOwnProperty.call(store.settings.printers, model);
  const id = model && !taken ? model : newKey("printer"); // kept under its model, so two windows that add the same one add it once
  const profile = { ...newProfile(), ...(id === model ? {} : { model }), ...(model ? {} : { name: t("printers.newName") }) };
  (fromQuote ? patchPricing : patchSettings)((s) => ({ printers: { ...s.printers, [id]: profile } }));
  return id;
}
/** A new printer, with its window open. */
export const newPrinter = (): void => { editingPrinter.value = put("", false); };
/** One click: the printer OrcaSlicer reports joins the list with the starting price and lifetime for the currency, if there are any. */
export function addPrinter(model: string, fromQuote = false): void {
  if (!model) return;
  const id = put(model, fromQuote);
  if (!store.settings.printers[id]) return; // a quote in another currency takes no edits of the shop's prices
  showToast({ title: t("printers.added", { model }), timeout: 12000, action: { label: t("printers.check"), run: () => { gotoSettings("settings-printers"); editingPrinter.value = id; } } });
}
export function removePrinter(id: string): void {
  const prev = store.settings.printers[id];
  if (!prev) return;
  patchSettings((s) => ({ printers: Object.fromEntries(Object.entries(s.printers).filter(([k]) => k !== id)) }));
  showToast({
    title: t("printers.removed", { model: nameOf(id, prev) || modelOf(id, prev) }),
    action: { label: t("common.undo"), run: () => patchSettings((s) => ({ printers: { ...s.printers, [id]: prev } })) },
  });
}
