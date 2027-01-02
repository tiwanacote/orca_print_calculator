// Choosing a filament for the slots of the working quote, and saving what the filament window says of one (docs/ux.md §5.3).
// A live quote keeps a choice by OrcaSlicer preset and color and the shop remembers it; an open saved quote is edited in its snapshot.
import { computed } from "vue";
import { manualOf } from "./derive";
import { byLabel, equalFilament, filamentByKey, orNone, pickKey, repriceSlot } from "./filaments";
import { isManual } from "./manual";
import { canApplySettings, currency, derived, digits, patchDraft, patchSettings, slotMatches, store } from "./store";
import type { Filament, HostPlate, PlateSnapshot, SlotMatchView } from "./types";

const filamentsOf = (plates: readonly PlateSnapshot[] | null | undefined): Filament[] => plates?.flatMap((p) => p.slots.flatMap((s) => (s.filament ? [s.filament] : []))) ?? [];
/** What this quote can choose from: the shop's list, with the quote's own values over it. In another currency only the quote's own.
 *  An open quote still offers the ones it was saved with, so trying another is never a one-way door. */
export const quoteFilaments = computed<Filament[]>(() => {
  const { frozenPlates, quoteId } = store.draft, saved = frozenPlates ? store.quotes.find((q) => q.id === quoteId)?.plates : null;
  const mine = [...filamentsOf(saved), ...Object.values(store.draft.filaments ?? {}), ...filamentsOf(frozenPlates)], keys = new Set(mine.map((f) => f.key));
  const all = [...new Map(mine.map((f) => [f.key, f])).values(), ...(canApplySettings.value ? store.settings.filaments.filter((f) => !keys.has(f.key)) : [])];
  return all.sort(byLabel);
});
/** The slots of this quote a filament is on. */
export const slotsWith = (key: string): SlotMatchView[] => Object.values(slotMatches.value).flat().filter((m) => m.filament?.key === key);
export const isListed = (key: string): boolean => store.settings.filaments.some((f) => f.key === key);

const without = <T>(rec: Readonly<Record<string, T>> | undefined, key: string): Record<string, T> => Object.fromEntries(Object.entries(rec ?? {}).filter(([k]) => k !== key));
/** A manual entry has no slice to say its material and color: the filament does. */
const look = (p: HostPlate | PlateSnapshot, f: Filament | null, s: { material?: string | null; color: string | null }) =>
  (f && isManual(p) ? { material: f.material.trim() || (s.material ?? null), color: f.color ?? s.color } : {});

/** Put a filament on a slot and on every other with the same preset and color; null is the general cost. */
export function chooseFilament(m: SlotMatchView, f: Filament | null): void {
  const k = pickKey(m.slot.preset, m.slot.color);
  const frozen = store.draft.frozenPlates;
  if (frozen) {
    const general = derived.value.defaults.filamentPerKgMinor;
    const takes = (p: PlateSnapshot, s: PlateSnapshot["slots"][number]): boolean => (k === null ? p.index === m.plateIndex && s.n === m.slot.n : pickKey(s.label, s.color) === k);
    return patchDraft({ frozenPlates: frozen.map((p) => (p.slots.some((s) => takes(p, s))
      ? { ...p, slots: p.slots.map((s, row) => (takes(p, s) ? { ...repriceSlot(s, f, general, `${p.index}:${row}`, digits.value), ...look(p, f, s) } : s)) } : p)) });
  }
  if (k === null) {
    store.plates = store.plates.map((p) => (p.index !== m.plateIndex ? p
      : { ...p, slots: p.slots.map((s) => (s.n === m.slot.n ? { ...s, filament: f ?? undefined, manual: undefined, ...look(p, f, s) } : s)) }));
    return;
  }
  const listed = !!f && isListed(f.key), mine = without(store.draft.filamentPicks, k);
  patchDraft({ filamentPicks: orNone(f && !listed ? { ...mine, [k]: f.key } : mine) }); // one the shop does not list is this quote's alone
  if (listed) patchSettings((s) => ({ filamentPicks: { ...s.filamentPicks, [k]: f.key } }));
  else if (!f) patchSettings((s) => ({ filamentPicks: without(s.filamentPicks, k), manualPrices: without(s.manualPrices, m.slot.preset) }));
}
/** A slot somebody chose a filament or typed a price for: it can go back to the general cost. */
export const isChosen = (m: SlotMatchView): boolean => m.filament !== null || (!store.draft.frozenPlates && manualOf(m.slot, store.settings, currency.value) !== undefined);

const put = (list: readonly Filament[], f: Filament): Filament[] => (list.some((x) => x.key === f.key) ? list.map((x) => (x.key === f.key ? f : x)) : [...list, f]);
export const putInList = (f: Filament): void => patchSettings((s) => ({ filaments: put(s.filaments, f) }));
/** Save a filament as typed for the slots of this quote and, with `toList`, in the shop's list. */
export function putFilament(f: Filament, toList: boolean, slots: readonly SlotMatchView[]): void {
  if (toList) putInList(f);
  if (!store.draft.frozenPlates) {
    const listed = filamentByKey({ settings: store.settings, draft: {} }, f.key), rest = without(store.draft.filaments, f.key);
    patchDraft({ filaments: orNone(listed && equalFilament(listed, f) ? rest : { ...rest, [f.key]: f }) });
  }
  for (const m of slots) chooseFilament(m, f);
}
