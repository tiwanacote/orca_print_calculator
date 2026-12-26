// Customer quote sheet (docs/ux.md §9). SheetModel is an explicit whitelist of display strings: nothing from the
// internal breakdown (costs, fees, margin, grams, channel, spools) can reach the sheet because it is never copied in.
// Every field is already formatted text; the Vue sheet and the HTML export both render this same object.
import { count, date, money, percent, quoteNo, quoteTitle } from "./format";
import { currentLocale, intlLocale, t } from "./i18n";
import type { ChannelOk, QuoteOk, QuotePlate, QuoteTax } from "./engine/quote";
import type { PartRow } from "./engine/parts";
import { splitLargestRemainder } from "./engine/quoteCosts";
import { taxOn } from "./engine/quotePricing";
import { DEFAULT_ACCENT, cleanDetails, validAccent, validLogo } from "./state/sheet";
import { taxLabel } from "./state/tax";
import type { QuoteDetails, SheetBrand } from "./state/types";

/** `key`: the row's place in QuoteDetails.rows. Material, color and photo are only ever what the user put on this quote. */
export type SheetRow = { key: string; label: string; qty: string; unit: string; amount: string; material: string; color: string; photo: string };
export type SheetModel = {
  lang: string; shop: string; heading: string; dateLabel: string; dateValue: string; validLabel: string; validValue: string;
  forLabel: string; customer: string; title: string; quantityLine: string; itemized: boolean;
  head: { item: string; qty: string; unit: string; amount: string };
  rows: SheetRow[]; subtotal: { label: string; value: string }; shipping: { label: string; value: string } | null;
  /** The customer's tax: a line of its own before the total (`tax`), or a note under it when the prices include it (`taxNote`). */
  tax: { label: string; value: string } | null; taxNote: string;
  discountNote: string; total: { label: string; value: string }; note: string; footer: string; made: string;
  /** Branding: logo data URI ("" = none), company lines under the shop name, accent color, payment block. */
  logo: string; contact: string[]; accent: string; payment: { label: string; text: string } | null;
  /** The same shop details one by one, the piece count and the texts of a design's own fields, for designs that place them apart. */
  reach: { taxId: string; phone: string; email: string; website: string; address: string }; quantity: string; fields: Record<string, string>;
};
export type SheetSource = {
  no: number | null; dateIso: string; title: string; customer: string; note: string; currency: string;
  plates: QuotePlate[]; quantity: number; result: QuoteOk; selected: ChannelOk; tax?: QuoteTax;
  sheet: { shopName: string; footer: string; validityDays: number; showMade?: boolean; fields?: Record<string, string> } & Partial<SheetBrand>; itemized: boolean;
  /** This quote's own sheet edits, and the picture behind a photo id ("" while it is not loaded). */
  details?: QuoteDetails; photo?: (id: string) => string;
};

const plateLabel = (p: QuotePlate): string => {
  const base = p.name ? t("plate.titleNamed", { n: p.index + 1, name: p.name }) : t("plate.title", { n: p.index + 1 });
  return p.copies > 1 ? `${base} × ${p.copies}` : base;
};

/** What a part is called on paper: its name; without one, the quote's title when it is the only part, else its plate. */
export const partLabel = (p: PartRow, alone: boolean, title: string): string => p.name || (alone ? title : t("plate.title", { n: (p.plates[0] ?? 0) + 1 }));

/** A hand-edited quotes.json can hold any JSON type: every text field goes through this before use. */
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const days = (n: unknown): number => (typeof n === "number" && Number.isFinite(n) ? n : 0);
/** `fromMs` + validity days as ISO text, or "" when either is out of range (a hand-edited date or day count must not throw). */
const validUntil = (fromMs: number, validityDays: unknown): string => {
  const end = new Date(fromMs + days(validityDays) * 86_400_000);
  return Number.isNaN(end.getTime()) ? "" : end.toISOString();
};

/** Logo, company lines, accent and payment block. Validated here: the last stop before markup and style. */
export function brandOf(b: Partial<SheetBrand>): Pick<SheetModel, "logo" | "contact" | "accent" | "payment"> {
  const lines = (v: unknown): string[] => str(v).split("\n").map((x) => x.trim()).filter(Boolean);
  const reach = [b.phone, b.email, b.website].map((x) => str(x).trim()).filter(Boolean).join(" · ");
  const payment = str(b.payment).trim();
  return {
    logo: validLogo(b.logo) ? b.logo : "", contact: [...lines(b.taxId), ...lines(b.address), ...(reach ? [reach] : [])],
    accent: validAccent(b.accent) ? b.accent : DEFAULT_ACCENT, payment: payment ? { label: t("sheet.payment"), text: payment } : null,
  };
}
const reachOf = (b: Partial<SheetBrand>): SheetModel["reach"] => ({ taxId: str(b.taxId).trim(), phone: str(b.phone).trim(), email: str(b.email).trim(), website: str(b.website).trim(), address: str(b.address).trim() });

/** `shipping`: this quote charges it apart. With shipping left out of the tax, the line says what the rate was taken on. */
function taxLines(tax: QuoteTax | undefined, amount: number, shipping: boolean, m: (minor: number) => string): Pick<SheetModel, "tax" | "taxNote"> {
  if (!tax?.bp) return { tax: null, taxNote: "" };
  const label = taxLabel(tax, intlLocale());
  if (tax.included) return { tax: null, taxNote: t("sheet.taxIncluded", { tax: label, amount: m(amount) }) };
  return { tax: { label: shipping && !tax.shipping ? t("sheet.taxOnSubtotal", { tax: label }) : label, value: m(amount) }, taxNote: "" };
}

/** A made-up one-line quote that shows the shop's own details: the live preview in Settings. */
export function sampleSheetModel(sheet: SheetSource["sheet"], currency: string, tax?: QuoteTax): SheetModel {
  const loc = intlLocale();
  const now = new Date();
  const end = validUntil(now.getTime(), sheet.validityDays);
  const unit = 4500, qty = 2, m = (minor: number) => money(minor, currency, loc);
  const taxed = tax?.bp ? taxOn(unit * qty, tax) : 0;
  return {
    lang: currentLocale(), shop: str(sheet.shopName), heading: t("sheet.quote", { no: quoteNo(1, loc) }),
    dateLabel: t("sheet.date"), dateValue: date(now.toISOString(), loc), validLabel: t("sheet.validUntil"), validValue: days(sheet.validityDays) > 0 ? date(end, loc) : "",
    forLabel: t("sheet.for"), customer: t("sheet.sampleCustomer"), title: t("sheet.sampleTitle"), quantityLine: "", itemized: false,
    head: { item: t("sheet.item"), qty: t("sheet.qty"), unit: t("sheet.unitPrice"), amount: t("sheet.amount") },
    rows: [{ key: "all", label: t("sheet.sampleTitle"), qty: count(qty, loc), unit: m(unit), amount: m(unit * qty), material: "", color: "", photo: "" }],
    quantity: count(qty, loc), fields: { ...sheet.fields },
    subtotal: { label: t("sheet.subtotal"), value: m(unit * qty) }, shipping: null, ...taxLines(tax, taxed, false, m), discountNote: "",
    total: { label: t("sheet.total"), value: m(unit * qty + (tax?.included ? 0 : taxed)) }, note: "", footer: str(sheet.footer), made: sheet.showMade === false ? "" : t("sheet.made"),
    ...brandOf(sheet), reach: reachOf(sheet),
  };
}

export function buildSheetModel(s: SheetSource): SheetModel {
  const loc = intlLocale();
  const m = (minor: number) => money(minor, s.currency, loc);
  const sel = s.selected;
  const parts = s.result.parts; // a quote by parts: a row each, whatever the detail level says
  const itemized = s.itemized && !parts;
  const quantity = parts ? parts.reduce((n, p) => n + p.quantity, 0) : s.quantity;
  const title = quoteTitle(s, loc);
  const included = s.plates.filter((p) => p.include);
  const own = cleanDetails(s.details);
  const row = (key: string, r: Pick<SheetRow, "label" | "qty" | "unit" | "amount">): SheetRow => {
    const d = own.rows?.[key] ?? {};
    const photo = d.photo ? s.photo?.(d.photo) ?? "" : "";
    return { key, ...r, label: d.label ?? r.label, material: d.material ?? "", color: d.color ?? "", photo: validLogo(photo) ? photo : "" };
  };
  const partRow = (p: PartRow): SheetRow[] => {
    const c = p.channels.find((x) => x.id === sel.id);
    return c?.ok ? [row(`part:${p.key}`, { label: partLabel(p, parts!.length === 1, title), qty: count(p.quantity, loc), unit: m(c.price), amount: m(c.orderTotal) })] : [];
  };
  const rows: SheetRow[] = parts ? parts.flatMap(partRow) : itemized
    ? splitLargestRemainder(sel.orderTotal, included.map((p) => s.result.plates.find((r) => r.index === p.index)?.totalMinor ?? 0))
      .map((amount, i) => row(String(included[i]!.index), { label: plateLabel(included[i]!), qty: "", unit: "", amount: m(amount) }))
    : [row("all", { label: title, qty: count(quantity, loc), unit: m(sel.price), amount: m(sel.orderTotal) })];
  const end = validUntil(new Date(s.dateIso).getTime(), s.sheet.validityDays);
  return {
    lang: currentLocale(), shop: str(s.sheet.shopName),
    heading: s.no === null ? t("sheet.draft") : t("sheet.quote", { no: quoteNo(s.no, loc) }),
    dateLabel: t("sheet.date"), dateValue: date(s.dateIso, loc),
    validLabel: t("sheet.validUntil"), validValue: days(s.sheet.validityDays) > 0 ? date(end, loc) : "",
    forLabel: t("sheet.for"), customer: s.customer, title,
    quantityLine: itemized ? `${t("sheet.qty")} ${count(quantity, loc)}` : "", itemized,
    head: { item: t("sheet.item"), qty: t("sheet.qty"), unit: t("sheet.unitPrice"), amount: t("sheet.amount") },
    rows, subtotal: { label: t("sheet.subtotal"), value: m(sel.orderTotal) },
    shipping: sel.shippingCharged > 0 ? { label: t("sheet.shipping"), value: m(sel.shippingCharged) } : null,
    ...taxLines(s.tax, sel.salesTax, sel.shippingCharged > 0, m),
    discountNote: sel.flags.discounted ? t("sheet.discountNote", { pct: percent(sel.effectiveDiscountBp, loc) }) : "",
    total: { label: t("sheet.total"), value: m(sel.grandTotal) }, note: s.note, footer: str(s.sheet.footer), made: s.sheet.showMade === false ? "" : t("sheet.made"),
    quantity: count(quantity, loc), fields: { ...s.sheet.fields, ...own.fields },
    ...brandOf(s.sheet), reach: reachOf(s.sheet),
  };
}

/** Paper palette: the sheet is always light (docs/ux.md §5.3 QuotePreview). */
export const PAPER = { bg: "#FFFFFF", fg: "#1F2328", muted: "#5C6664", rule: "#446600", band: "#F4F6F5", line: "#DDE1E0" } as const;

export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

const CSS = `
*{box-sizing:border-box}body{margin:0;background:${PAPER.bg};color:${PAPER.fg};font:11pt/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:720px;margin:0 auto;padding:32px}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.logo{display:block;max-height:64px;max-width:240px;margin-bottom:8px}.co{font-size:12px;color:${PAPER.muted};margin:2px 0 0}
.shop{font-size:20px;font-weight:700;letter-spacing:-.01em}.no{font-size:17px;font-weight:600;white-space:nowrap}.muted{color:${PAPER.muted}}.small{font-size:12px;color:${PAPER.muted}}
.meta{display:flex;justify-content:space-between;margin-top:6px;gap:16px}
hr.rule{border:0;border-top:2px solid var(--accent,${PAPER.rule});margin:12px 0}
h1{font-size:17px;font-weight:650;margin:0 0 8px}
table{width:100%;border-collapse:collapse}th{text-align:left;font-weight:700;color:${PAPER.muted};font-size:10.5px;letter-spacing:.05em;text-transform:uppercase;padding:6px 0;border-bottom:1px solid ${PAPER.muted}}
td{padding:8px 0;border-bottom:1px solid ${PAPER.line};font-variant-numeric:tabular-nums}.r{text-align:right;white-space:nowrap}
.sum{display:flex;justify-content:space-between;margin-top:6px}
.total{display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding:10px 12px;background:${PAPER.band};border-top:2px solid var(--accent,${PAPER.rule});font-weight:600}
.total strong{font-size:22px;font-weight:700;letter-spacing:-.01em;color:${PAPER.fg};font-variant-numeric:tabular-nums}
p.n{margin:12px 0 0;white-space:pre-wrap}
td .small{display:block}.photo{display:block;max-width:120px;max-height:120px;margin-top:6px}
@page{margin:16mm}@media print{body{color:#000;background:none}.muted,.small,th{color:#000}main{padding:0}.total{background:none}.total strong{color:#000}}
`;

const dl = (a: string, b: string) => (b ? `<span><span class="muted">${esc(a)}</span> ${esc(b)}</span>` : "<span></span>");

/** "PLA · White", or whichever of the two the quote has. */
export const rowDetail = (r: SheetRow): string => [r.material, r.color].filter(Boolean).join(" · ");
const itemCell = (r: SheetRow): string => `<td>${esc(r.label)}${rowDetail(r) ? `<span class="small">${esc(rowDetail(r))}</span>` : ""}${r.photo ? `<img class="photo" alt="" src="${esc(r.photo)}">` : ""}</td>`;

/** Standalone HTML: inline style, no scripts, no external resources, every string escaped. */
export function sheetHtml(m: SheetModel): string {
  const head = m.itemized
    ? `<tr><th>${esc(m.head.item)}</th><th class="r">${esc(m.head.amount)}</th></tr>`
    : `<tr><th>${esc(m.head.item)}</th><th class="r">${esc(m.head.qty)}</th><th class="r">${esc(m.head.unit)}</th><th class="r">${esc(m.head.amount)}</th></tr>`;
  const rows = m.rows.map((r) => (m.itemized
    ? `<tr>${itemCell(r)}<td class="r">${esc(r.amount)}</td></tr>`
    : `<tr>${itemCell(r)}<td class="r">${esc(r.qty)}</td><td class="r">${esc(r.unit)}</td><td class="r">${esc(r.amount)}</td></tr>`)).join("");
  const body = [
    `<div class="top"><div>${m.logo ? `<img class="logo" alt="" src="${esc(m.logo)}">` : ""}<span class="shop">${esc(m.shop)}</span>${m.contact.map((c) => `<p class="co">${esc(c)}</p>`).join("")}</div><span class="no">${esc(m.heading)}</span></div>`,
    `<div class="meta">${dl(m.forLabel, m.customer)}${dl(m.dateLabel, m.dateValue)}</div>`,
    m.validValue ? `<div class="meta"><span></span>${dl(m.validLabel, m.validValue)}</div>` : "",
    `<hr class="rule">`,
    `<h1>${esc(m.title)}</h1>`,
    m.quantityLine ? `<p class="small">${esc(m.quantityLine)}</p>` : "",
    `<table>${head}${rows}</table>`,
    `<div class="sum"><span>${esc(m.subtotal.label)}</span><span>${esc(m.subtotal.value)}</span></div>`,
    m.shipping ? `<div class="sum"><span>${esc(m.shipping.label)}</span><span>${esc(m.shipping.value)}</span></div>` : "",
    m.discountNote ? `<p class="small">${esc(m.discountNote)}</p>` : "",
    m.tax ? `<div class="sum"><span>${esc(m.tax.label)}</span><span>${esc(m.tax.value)}</span></div>` : "",
    `<div class="total"><span>${esc(m.total.label)}</span><strong>${esc(m.total.value)}</strong></div>`,
    m.taxNote ? `<p class="small">${esc(m.taxNote)}</p>` : "",
    m.note ? `<p class="n">${esc(m.note)}</p>` : "",
    m.payment ? `<p class="n"><strong>${esc(m.payment.label)}</strong><br>${esc(m.payment.text)}</p>` : "",
    m.footer ? `<p class="n muted">${esc(m.footer)}</p>` : "",
    m.made ? `<p class="small">${esc(m.made)}</p>` : "",
  ].join("");
  return `<!doctype html><html lang="${esc(m.lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(`${m.shop} ${m.heading}`.trim())}</title><style>${CSS}</style></head><body><main style="--accent:${esc(m.accent)}">${body}</main></body></html>`;
}
