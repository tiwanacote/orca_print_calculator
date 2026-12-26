// Internal CSV (docs/ux.md §9.3): UTF-8 BOM, CRLF, RFC 4180 quoting, major units, no symbols. Separator and decimal mark follow
// the page language (";" and "," where Excel's list separator is ";") unless Settings › General picks them (CALC-009).
// Column names, row kinds and yes/no stay English in every language: they are for spreadsheets and scripts.
// This is the owner's breakdown, never the customer sheet.
import { mulDivRound } from "./engine/costs";
import { itemsPrints, orderCharges, platesOrderCost } from "./engine/items";
import { splitLargestRemainder } from "./engine/quoteCosts";
import { LEGACY_CALC, PIECE_CALC, type ChannelOk, type QuoteOk, type QuoteInput } from "./engine/quote";
import { safeDigits } from "./state/derive";
import { taxLabel } from "./state/tax";
import { isProduct } from "./state/items";
import type { PlateSnapshot, SavedQuote } from "./state/types";
import { decimalString, quoteTitle } from "./format";
import { itemLabels } from "./itemLabels";
import { intlLocale, t, type Locale } from "./i18n";
import type { CsvSeparator } from "./state/types";

export type CsvFormat = { sep: "," | ";"; dec: "." | "," };
export const COMMA: CsvFormat = { sep: ",", dec: "." };
export const SEMICOLON: CsvFormat = { sep: ";", dec: "," };
/** Languages whose usual system list separator is ";" (Excel splits a double-clicked CSV on it). */
const SEMICOLON_LOCALES: readonly Locale[] = ["pt-BR", "es", "de", "pl", "ru", "it"];
export const csvFormat = (setting: CsvSeparator | undefined, locale: Locale): CsvFormat =>
  setting === "comma" ? COMMA : setting === "semicolon" ? SEMICOLON : SEMICOLON_LOCALES.includes(locale) ? SEMICOLON : COMMA;

export const CSV_BOM = "﻿";
export const CSV_HEADER = ["quote_no", "date", "customer", "title", "currency", "channel", "quantity", "kind", "item", "per_piece", "per_order"] as const;

/** Text cell: formula-injection guard (= + - @ after any leading whitespace, and tab / CR, get a leading '), then RFC 4180 quoting. */
export function csvText(v: string, f: CsvFormat = COMMA): string {
  const s = /^[\s\u00A0\u3000]*[=+\-@]|^[\t\r]/u.test(v) ? `'${v}` : v;
  return /["\r\n]/.test(s) || s.includes(f.sep) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Exact integer minor units -> "12.50" at `digits` decimals (no float, no grouping). */
export const csvMoney = (minor: number, digits: number, f: CsvFormat = COMMA): string => {
  const s = decimalString(minor, digits);
  return f.dec === "." ? s : s.replace(".", ",");
};
const csvPct = (bp: number, f: CsvFormat): string => { const s = (bp / 100).toFixed(1); return f.dec === "." ? s : s.replace(".", ","); };

export type CsvSource = {
  no: number | null; dateIso: string; customer: string; title: string; currency: string; digits: number;
  input: QuoteInput; result: QuoteOk; selected: ChannelOk;
  /** For the names of the parts a product is made of. */
  plates?: readonly Pick<PlateSnapshot, "index" | "parts">[];
};

/**
 * One quote. By items there is no one piece: each product or loose part has its own rows (price, cost and profit, with its own
 * quantity), a product also what each of its parts costs, and the other rows carry the order's amount only. In a quote from before
 * items every amount is per piece and for the order.
 */
export function buildCsv(s: CsvSource, f: CsvFormat = COMMA): string {
  const { result: r, selected: sel, digits: dg } = s;
  const items = r.items, q = items ? items.reduce((n, p) => n + p.quantity, 0) : s.input.quantity;
  const m = (n: number) => csvMoney(n, dg, f);
  const x = (v: string) => csvText(v, f);
  const title = quoteTitle(s, intlLocale());
  const head = [s.no === null ? "" : String(s.no).padStart(4, "0"), x(s.dateIso), x(s.customer), x(title), x(s.currency), x(sel.name)];
  const line = (n: number, kind: string, item: string, piece: string, order: string) => [...head, String(n), kind, x(item), piece, order].join(f.sep);
  const row = (kind: string, item: string, piece = "", order = "") => line(q, kind, item, items && kind !== "margin" ? "" : piece, order);
  const channel = s.input.channels.find((c) => c.id === sel.id);
  const tax = mulDivRound(sel.price, channel?.taxBp ?? 0, 10000);
  const orderTax = items && channel ? orderCharges(channel, items).tax : tax * q;
  const orderFees = items ? sel.fees - orderTax : (sel.fees - tax) * q;
  const prints = items ? itemsPrints(s.input) : null;
  const piece = (s.input.calc ?? LEGACY_CALC) >= PIECE_CALC;
  // calc 4 plate rows leave a run's labor out; by items it is paid per plate and in them
  const labor = items ? undefined : r.lines.find((l) => l.id === "labor" && l.perOrder > 0);
  const plateLabel = (p: QuoteOk["plates"][number]) => (p.name ? t("plate.titleNamed", { n: p.index + 1, name: p.name }) : t("plate.title", { n: p.index + 1 }));
  const labels = itemLabels(items ?? [], title), partNames = new Map((s.plates ?? []).flatMap((p) => (p.parts ?? []).map((k) => [k.key, k.name || t("plate.title", { n: p.index + 1 })] as const)));
  const itemRows = (items ?? []).flatMap((x) => {
    const c = x.channels.find((k) => k.id === sel.id), name = labels.get(x.id)!;
    if (!c?.ok) return [];
    // split from the row's own cost, so the parts (and what is not a part's: extras, order costs) add up to it to the cent
    const costs = splitLargestRemainder(x.orderCost, [...x.parts.map((p) => p.share), x.otherCost]);
    return [line(x.quantity, "item", name, m(c.price), m(c.orderTotal)), line(x.quantity, "item_cost", name, m(x.unitCost), m(x.orderCost)), line(x.quantity, "item_profit", name, m(c.profit), m(c.orderProfit)),
      // what a product is made of, for the shop: pieces of each part in the order, one piece's cost, and what they put into the row
      ...(isProduct(x.id) ? x.parts.map((p, k) => line(p.units * x.quantity, "item_part", `${name} / ${partNames.get(p.key) ?? p.key}`, m(p.cost), m(costs[k]!))) : [])];
  });
  // the pieces ordered over the pieces of a run
  const paid = r.plates.filter((p) => p.include);
  // by items: split from the order's cost, so the plate rows add up to it (less the extras of each unit sold) to the cent
  const byItems = prints && splitLargestRemainder(platesOrderCost(s.input, r.unitCost), paid.map((p) => Math.round(p.unitMinor * (prints.get(p.index) ?? 0) * 1000)));
  const plateOrder = (p: QuoteOk["plates"][number], k: number): number => (byItems ? byItems[k]! : mulDivRound(p.totalMinor, r.piecesPrinted, s.input.unitsPerSet ?? 1));
  const rows = [
    ...itemRows,
    // calc 4: a plate's per-piece cell is its share of one piece; before, it was the plate's own cost
    ...paid.map((p, k) => row("plate", plateLabel(p), m(piece ? p.pieceMinor : p.unitMinor), m(plateOrder(p, k)))),
    // calc 4 plate rows leave the run's labor out (it is paid once per run): its own row, so the plate rows add up
    ...(piece && labor ? [row("plate_labor", t("line.labor"), m(labor.perPiece), m(labor.perOrder))] : []),
    ...r.lines.map((l) => row("cost", t(`line.${l.id}`), m(l.perPiece), m(l.perOrder))),
    row("cost_total", t(items ? "costs.order" : "line.costTotal"), m(r.unitCostAtQuantity), m(r.orderCost)),
    ...(piece && !items ? [row("run_cost", t("costs.perRun"), "", m(r.runCost))] : []),
    ...(piece && r.spareCost > 0 ? [row("spares", t("price.spare", { n: r.sparePieces }), "", m(r.spareCost))] : []),
    row("fee", t("line.fees"), m(sel.fees - tax), m(orderFees)),
    row("tax", t("line.tax"), m(tax), m(orderTax)),
    row("price", t(items ? "sheet.subtotal" : "sheet.unitPrice"), m(sel.price), m(sel.orderTotal)),
    row("shipping", t("line.shipping"), "", m(sel.shippingCharged)),
    // the customer's tax, never the channel's own ("tax", above): on top of price and shipping, or already inside them
    ...(s.input.tax ? [row(s.input.tax.included ? "sales_tax_included" : "sales_tax", taxLabel(s.input.tax, intlLocale()), "", m(sel.salesTax))] : []),
    row("total", t("sheet.total"), "", m(sel.grandTotal)),
    row("profit", t("line.profit"), m(sel.profit), m(sel.orderProfit)),
    row("margin", t("quotes.col.margin"), csvPct(sel.marginBp, f), ""),
  ];
  return CSV_BOM + [CSV_HEADER.join(f.sep), ...rows].join("\r\n") + "\r\n";
}

export const QUOTE_LIST_HEADER = ["quote_no", "date", "customer", "title", "currency", "channel", "quantity", "unit_price", "total", "margin_pct", "complete"] as const;

/** One row per saved quote from its frozen summary (never recomputed), money in each quote's own currency. `complete` is the export rule. */
export function buildQuoteListCsv(quotes: readonly SavedQuote[], complete: (q: SavedQuote) => boolean, f: CsvFormat = COMMA): string {
  const x = (v: string) => csvText(v, f);
  const rows = quotes.map((q) => {
    const m = (n: number) => csvMoney(n, safeDigits(q.currency), f);
    return [String(q.no).padStart(4, "0"), x(q.updatedAt), x(q.customer), x(quoteTitle(q, intlLocale())), x(q.currency), x(q.summary.channelName),
      String(q.summary.quantity), (q.input.items?.length ?? 0) > 1 ? "" : m(q.summary.price), // several rows have no one unit price
      m(q.summary.grandTotal), csvPct(q.summary.marginBp, f), complete(q) ? "yes" : "no"].join(f.sep);
  });
  return CSV_BOM + [QUOTE_LIST_HEADER.join(f.sep), ...rows].join("\r\n") + "\r\n";
}
