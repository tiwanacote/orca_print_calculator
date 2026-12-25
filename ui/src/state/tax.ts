// The customer's tax in words: how it is named on the page, the sheet and the CSV. The amounts are the engine's (quotePricing.ts).
import { t } from "../i18n";
import type { QuoteTax } from "../engine/quote";

export const NO_TAX: QuoteTax = { name: "", bp: 0, included: false, shipping: true };
export const TAX_NAME_MAX = 30;

/** The user's own word for it ("IVA", "GST"), or "Tax" in the page's language. */
export const taxName = (tax: Pick<QuoteTax, "name">): string => tax.name.trim() || t("field.tax");
/** "21%", "10.5%", "8.25%": tax rates go to two decimals, unlike the page's other percentages. */
export const taxRate = (bp: number, locale: string): string => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(bp / 10000);
/** "IVA 21%" */
export const taxLabel = (tax: Pick<QuoteTax, "name" | "bp">, locale: string): string => `${taxName(tax)} ${taxRate(tax.bp, locale)}`;
/** "IVA 21% · added at the end", the row's summary and what Reset goes back to. */
export const taxSummary = (tax: QuoteTax, locale: string): string =>
  tax.bp ? t(tax.included ? "summary.taxIncluded" : "summary.taxAdded", { tax: taxLabel(tax, locale) }) : t("summary.noTax");
/** How costs have to be typed for this tax, or "" with none. Nothing converts them: the first sentence is the banner's title. */
export const taxCosts = (tax: QuoteTax): string => (tax.bp ? t(tax.included ? "tax.costsWith" : "tax.costsWithout", { tax: taxName(tax) }) : "");
