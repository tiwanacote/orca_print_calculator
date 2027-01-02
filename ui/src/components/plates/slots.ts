// Shared helpers for plate chips, material rows and the filament picker (docs/ux.md §5.3 T4.3).
import { amount } from "../../state/amounts";
import { t } from "../../i18n";
import { filamentLabel } from "../../state/filaments";
import { digits } from "../../state/store";
import type { Filament, SlotMatchView } from "../../state/types";

export const UNKNOWN = "—";

/** A preset as people read it: the last path segment (`_local/spooler/3D Procer PLA @Snapmaker U1` -> `3D Procer PLA`), without `@printer` or any `(#id)`. */
export const presetName = (preset: string): string => {
  const name = preset.split("/").pop()!.replace(/\s*@.*$/, "").replace(/\(#\d+\)/g, " ").replace(/\s+/g, " ").trim();
  return name || preset.split("/").pop()!.trim() || preset;
};

/** A filament in one line: "PLA · Grilon3 Apple green". */
export const filamentText = (f: Filament): string => [...new Set([f.material.trim(), filamentLabel(f)])].filter(Boolean).join(" · ") || UNKNOWN;
/** Chip text: the chosen filament, else the material type when the host knows it ("PLA"), else the readable preset name without "Generic". */
export const chipLabel = (m: SlotMatchView): string =>
  (m.filament ? filamentText(m.filament) : m.slot.material?.trim() || presetName(m.slot.preset).replace(/^Generic\s+/i, "") || m.slot.preset);

export const sourceText = (m: SlotMatchView): string => (m.source === "saved" ? t("match.pricedBy.saved") : t(`match.source.${m.source}`));
/** What priced the slot, said plainly: "its own price", "general cost", "Orca preset", "typed". */
export const pricedByText = (m: SlotMatchView): string => (m.priceSource === null ? "" : m.priceSource === "saved" ? t("match.pricedBy.saved") : t(`match.price.${m.priceSource}`));

export const kgMoney = (minor: number): string => `${amount(minor)}/kg`;
export const perKg = (price: number): string => kgMoney(Math.round(price * 10 ** digits.value));
