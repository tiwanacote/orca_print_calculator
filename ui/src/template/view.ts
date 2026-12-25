// The names a design can use, filled from the same whitelist the classic sheet prints (SheetModel): no cost, fee, margin, weight,
// time or spool can be asked for, because none of them is in there.
import { t } from "../i18n";
import type { SheetModel } from "../quoteExport";
import { LABEL_NAMES, parseTemplate, renderTemplate, type Template, type TemplateView } from "./engine";
import { standaloneHtml } from "./sanitize";

/** What each label says, in the page's language. The guide in a downloaded design reads the same table. */
export const labelText = (name: (typeof LABEL_NAMES)[number]): string => t(name === "material" ? "manual.material" : `sheet.${name}`);

export function viewOf(m: SheetModel, tpl: Template): TemplateView {
  const view: TemplateView = {
    lang: m.lang, accent: m.accent, logo: m.logo, shop: m.shop, contact: m.contact, ...m.reach,
    heading: m.heading, date: m.dateValue, validUntil: m.validValue, customer: m.customer, title: m.title, quantity: m.quantity,
    itemized: m.itemized, rows: m.rows.map(({ key: _key, ...r }) => r),
    subtotal: m.subtotal.value, shipping: m.shipping?.value ?? "", taxName: m.tax?.label ?? "", tax: m.tax?.value ?? "", taxNote: m.taxNote, discountNote: m.discountNote, total: m.total.value,
    note: m.note, payment: m.payment?.text ?? "", footer: m.footer, made: m.made,
  };
  for (const n of LABEL_NAMES) view[`labels.${n}`] = labelText(n);
  for (const f of tpl.fields) view[`field:${f.name}`] = fieldText(m.fields, f);
  return view;
}

/** The text of one field: the quote's or the shop's, even an empty one; else what the design itself says. */
export const fieldText = (values: Record<string, string> | undefined, f: { name: string; fallback: string }): string =>
  values && Object.prototype.hasOwnProperty.call(values, f.name) ? values[f.name]! : f.fallback;

const parsed = new Map<string, Template>(); // by source text: a preview draws the same design on every key typed
export function templateOf(html: string): Template {
  let tpl = parsed.get(html);
  if (!tpl) {
    if (parsed.size > 40) parsed.clear();
    parsed.set(html, tpl = parseTemplate(html));
  }
  return tpl;
}

export function drawSheet(m: SheetModel, html: string): string {
  const tpl = templateOf(html);
  return renderTemplate(tpl, viewOf(m, tpl));
}

/** The tags a design lacks to say this sheet's tax ("" = it says it): the total would hold an amount the customer cannot see. */
export function missingTax(m: SheetModel, html: string | null): string {
  const shows = (name: string): boolean => new RegExp(`\\{\\{\\{?\\s*&?\\s*${name}\\s*\\}\\}`).test((html ?? "").replace(/<!--[\s\S]*?-->/g, ""));
  if (html === null) return "";
  return m.tax && !shows("tax") ? "{{taxName}} {{tax}}" : m.taxNote && !shows("taxNote") ? "{{taxNote}}" : "";
}

export const drawFile = (m: SheetModel, html: string): string => standaloneHtml(drawSheet(m, html), m.lang, `${m.shop} ${m.heading}`.trim());
