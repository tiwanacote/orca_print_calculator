// What the rows of a quote are called where the user typed no name. Alone in the quote, a row is what the quote's title says; next
// to others a product is numbered and a part nobody named goes by its plate.
import { t } from "./i18n";
import { isProduct } from "./state/items";

/** A part's name; one nobody named goes by the plate it is on. */
export const partName = (p: { name: string; plates: readonly number[] }): string => p.name || t("plate.title", { n: (p.plates[0] ?? 0) + 1 });

type Labelled = { id: string; name: string; parts: readonly { plates: readonly number[] }[] };

export function itemLabels(rows: readonly Labelled[], title: string): Map<string, string> {
  let n = 0;
  return new Map(rows.map((r) => {
    const own = isProduct(r.id) ? t("items.product", { n: ++n }) : t("plate.title", { n: (r.parts[0]?.plates[0] ?? 0) + 1 });
    return [r.id, r.name || (rows.length === 1 && title.trim()) || own] as const;
  }));
}
