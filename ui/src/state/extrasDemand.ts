// How much of each catalog extra a quote consumes, to compare with the units on hand (read-only: nothing is deducted
// here or in any other service). Pure. Per piece: every unit sold of its row (or of every row); in a quote from before items, every
// piece printed. Per plate: every print of an included plate, a partial one too. Per order: once.
import { itemsPrints } from "../engine/items";
import type { CatalogExtra, QuoteExtra, QuoteInput } from "./types";

/** `rows`: units ordered of each row, by id (quotes by items). */
export type ProductionPlan = { pieces: number; copies: number; runs: number; rows?: ReadonlyMap<string, number> };
type PlanInput = Partial<Pick<QuoteInput, "mode" | "items">>;

/** Runs, pieces printed and plate copies per run, read from the quote's own input (the same numbers the engine prices).
 *  By items, each plate is printed as often as its parts need: one "run" of all those prints. */
export function planOf(input: { plates: readonly Pick<QuoteInput["plates"][number], "include" | "copies">[]; quantity: number; unitsPerSet?: number } & PlanInput): ProductionPlan {
  if (input.mode === "items") {
    const rows = new Map((input.items ?? []).map((x) => [x.id, x.quantity]));
    return { pieces: [...rows.values()].reduce((sum, n) => sum + n, 0), copies: [...itemsPrints(input as QuoteInput).values()].reduce((sum, n) => sum + wholePrints(n), 0), runs: 1, rows };
  }
  const unitsPerSet = Math.max(1, input.unitsPerSet ?? 1);
  const runs = Math.max(1, Math.ceil(Math.max(1, input.quantity) / unitsPerSet));
  const copies = input.plates.reduce((sum, p) => sum + (p.include ? p.copies : 0), 0);
  return { pieces: runs * unitsPerSet, copies, runs };
}
/** A mixed plate's shares add up to a whole number only within float noise. */
const wholePrints = (n: number): number => Math.ceil(n - 1e-6);

/** Quantity (E3, same scale as the catalog's stock) one row needs. */
export const needOf = (e: Pick<QuoteExtra, "per" | "qtyE3" | "item">, plan: ProductionPlan): number =>
  e.per === "piece" ? e.qtyE3 * (e.item === undefined || !plan.rows ? plan.pieces : plan.rows.get(e.item) ?? 0) : e.per === "plate" ? e.qtyE3 * plan.copies * plan.runs : e.qtyE3;

/**
 * The catalog item a row stands for: its `catalogKey` while that item exists (renaming either side keeps the link),
 * else, for rows saved before the key existed, the item with the same name.
 */
export function catalogItemOf(e: Pick<QuoteExtra, "label" | "catalogKey">, catalog: readonly CatalogExtra[]): CatalogExtra | undefined {
  return (e.catalogKey !== undefined ? catalog.find((c) => c.key === e.catalogKey) : undefined) ?? catalog.find((c) => c.label === e.label);
}

/** Total need per catalog item key, over every row that stands for it. */
export function demandByItem(extras: readonly QuoteExtra[], catalog: readonly CatalogExtra[], plan: ProductionPlan): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of extras) {
    const item = catalogItemOf(e, catalog);
    if (item) out.set(item.key, (out.get(item.key) ?? 0) + needOf(e, plan));
  }
  return out;
}
