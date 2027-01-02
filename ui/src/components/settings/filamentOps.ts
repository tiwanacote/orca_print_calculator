// The window that adds or edits a filament, opened from Settings › Costs (the shop's list) or from the calculator (this quote), and
// removing one with Undo. What it saves goes through state/filamentActions.ts.
import { shallowRef } from "vue";
import { t } from "../../i18n";
import { newKey } from "../../ids";
import { slotsWith } from "../../state/filamentActions";
import { filamentLabel } from "../../state/filaments";
import { patchSettings, store } from "../../state/store";
import type { Filament, SlotMatchView } from "../../state/types";
import { showToast } from "@orca-plugins/ui-foundation/src/components";

/** `slots`: the ones of the working quote it is for; null edits the shop's list. */
export type FilamentEdit = { start: Filament; isNew: boolean; slots: readonly SlotMatchView[] | null };
/** What the window shows; null while closed. */
export const filamentEdit = shallowRef<FilamentEdit | null>(null);

const blank = (of: Partial<Filament> = {}): Filament => ({ key: newKey("fil"), material: "", brand: "", name: "", color: null, minor: null, ...of });
export const addToList = (): void => { filamentEdit.value = { start: blank(), isNew: true, slots: null }; };
export const editInList = (start: Filament): void => { filamentEdit.value = { start, isNew: false, slots: null }; };
/** A new one for a slot starts as the slicer has it: its material and its color. */
export const addForSlot = (m: SlotMatchView): void => {
  filamentEdit.value = { start: blank({ material: m.slot.material?.trim() ?? "", color: /^#[0-9a-f]{6}$/i.test(m.slot.color ?? "") ? m.slot.color : null }), isNew: true, slots: [m] };
};
/** Edit one for every slot of the quote that has it. */
export const editInQuote = (start: Filament): void => { filamentEdit.value = { start, isNew: false, slots: slotsWith(start.key) }; };

/** Quotes keep their own copy, and a choice made for it comes back with Undo. */
export function removeFilament(key: string): void {
  const index = store.settings.filaments.findIndex((f) => f.key === key), gone = store.settings.filaments[index];
  if (!gone) return;
  patchSettings((s) => ({ filaments: s.filaments.filter((f) => f.key !== key) }));
  showToast({
    title: t("catalog.removed", { name: filamentLabel(gone) }),
    action: { label: t("common.undo"), run: () => patchSettings((s) => (s.filaments.some((f) => f.key === key) ? {} : { filaments: [...s.filaments.slice(0, index), gone, ...s.filaments.slice(index)] })) },
  });
}
