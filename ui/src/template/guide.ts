// What a downloaded design says about itself: a comment at its top with every name it can use, in the page's language. It is the
// whole manual, so the file alone is enough for the user, or for the AI assistant they hand it to.
import { t } from "../i18n";
import { LABEL_NAMES, ROW_NAMES, TOP_NAMES } from "./engine";
import { labelText } from "./view";

type Top = Exclude<(typeof TOP_NAMES)[number], "rows" | "itemized">;
const TOP = (): Record<Top, string> => ({
  shop: t("sheet.shopName"), logo: t("sheet.logo"), accent: t("sheet.accent"), contact: t("sheet.groupContact"), taxId: t("sheet.taxId"),
  phone: t("sheet.phone"), email: t("sheet.email"), website: t("sheet.website"), address: t("sheet.address"), heading: t("sheet.quote", { no: "0042" }),
  date: t("sheet.date"), validUntil: t("sheet.validUntil"), customer: t("quote.customer"), title: t("quote.title"), quantity: t("sheet.qty"),
  subtotal: t("sheet.subtotal"), shipping: t("sheet.shipping"), taxName: t("field.taxName"), tax: t("field.tax"),
  taxNote: t("sheet.taxIncluded", { tax: `${t("field.tax")} 10%`, amount: "…" }), discountNote: t("sheet.discountNote", { pct: "10%" }), total: t("sheet.total"),
  note: t("quote.note"), payment: t("sheet.payment"), footer: t("sheet.footer"), made: t("sheet.made"), lang: t("header.language"),
});
const ROW = (): Record<(typeof ROW_NAMES)[number], string> => ({
  label: t("details.label"), qty: t("sheet.qty"), unit: t("sheet.unitPrice"), amount: t("sheet.amount"), material: t("manual.material"), color: t("sheet.color"), photo: t("details.photo"),
});

export function guideText(): string {
  const line = (tag: string, says: string): string => `  ${tag.padEnd(24)} ${says}`;
  const top = TOP(), row = ROW();
  const plain = (Object.keys(top) as Top[]).filter((k) => k !== "contact" && k !== "logo");
  return [
    t("guide.intro", { place: `${t("nav.settings")} › ${t("settings.group.sheet")}` }), "",
    t("guide.values"), ...plain.map((k) => line(`{{${k}}}`, top[k])),
    line('<img src="{{logo}}">', top.logo), "",
    t("guide.labels"), ...LABEL_NAMES.map((k) => line(`{{labels.${k}}}`, labelText(k))), "",
    t("guide.rows"), line("{{#rows}} … {{/rows}}", ""), ...ROW_NAMES.map((k) => line(k === "photo" ? '<img src="{{photo}}">' : `{{${k}}}`, row[k])),
    line("{{#contact}} … {{/contact}}", `${top.contact}: {{.}}`), "",
    line("{{#note}} … {{/note}}", t("guide.if")), line("{{^note}} … {{/note}}", t("guide.ifNot")),
    line("{{#itemized}} … {{/itemized}}", t("sheet.itemized")), line("{{^itemized}} … {{/itemized}}", t("sheet.summary")), "",
    line(`{{field:${t("guide.example")}}}`, t("guide.field")), "",
    t("guide.rules"),
  ].map((l) => l.trimEnd()).join("\n");
}

/** A design as a file to edit: the guide, then the design. A second download never stacks guides: only built-in ones get it. */
export const withGuide = (html: string): string => `<!--\n${guideText().replace(/--+>?/g, "-")}\n-->\n${html.trimStart()}`;
