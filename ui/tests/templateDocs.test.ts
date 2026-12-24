// The three texts that explain quote designs (docs/quote-templates.md and both READMEs) against the page: every name they promise
// exists, none is missing, the buttons they name are the real ones, and their examples work as they are.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { setLocale, t } from "../src/i18n";
import { sampleSheetModel } from "../src/quoteExport";
import { defaultSettings } from "../src/state/defaults";
import { LABEL_NAMES, MAX_FIELDS, ROW_NAMES, TOP_NAMES, parseTemplate } from "../src/template/engine";
import { sanitizeSheet } from "../src/template/sanitize";
import { drawSheet } from "../src/template/view";
import { MAX_TEMPLATES } from "../src/state/templates";

const read = (name: string): string => readFileSync(`../${name}`, "utf8");
const doc = read("docs/quote-templates.md");
const firstHtml = (text: string): string => text.split("```html\n")[1]!.split("```")[0]!;
const section = (file: string, title: string): string => read(file).split(`\n## 🧾 ${title}\n`)[1]!.split("\n## ")[0]!;
const TEXTS = [
  { file: "docs/quote-templates.md", lang: "en", text: doc, example: firstHtml(doc.split("## Example")[1]!), field: ["Warranty", "30 days against printing defects"] },
  ...([["README.md", "en", "Quote designs in HTML", "Warranty", "30 days against printing defects"], ["README.pt-BR.md", "pt-BR", "Modelos de orçamento em HTML", "Garantia", "30 dias contra defeitos de impressão"]] as const)
    .map(([file, lang, title, ...field]) => ({ file, lang, text: section(file, title), example: firstHtml(section(file, title)), field })),
] as const;
beforeEach(() => { setLocale("en"); });

describe.each(TEXTS)("$file", ({ file, lang, text, example, field }) => {
  test("every name is there", () => {
    for (const n of [...TOP_NAMES, ...ROW_NAMES]) expect(text, n).toMatch(new RegExp(`\`${n}\`|\\{\\{#${n}\\}\\}`));
    for (const n of LABEL_NAMES) expect(text, n).toMatch(file.startsWith("README") ? new RegExp(`\`labels\\.${n}\``) : new RegExp(`\`${n}\``));
  });
  test("the example works as it is", () => {
    const [name, fallback] = field;
    expect(parseTemplate(example)).toMatchObject({ unknown: [], error: null, fields: [{ name, fallback }] });
    const { doc: page, removed } = sanitizeSheet(drawSheet(sampleSheetModel({ ...defaultSettings("USD", "Direct").sheet, shopName: "Sample Shop" }, "USD"), example));
    expect(removed).toEqual([]);
    expect(page.querySelector("h1")!.textContent).toBe("Sample Shop");
    expect(page.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(page.body.textContent).toContain(fallback);
  });
  test("the buttons it names are the page's", () => {
    setLocale(lang);
    for (const label of [`${t("nav.settings")} › ${t("settings.group.sheet")}`, t("design.download"), t("design.upload"), t("quote.print"), t("details.title")]) expect(text).toContain(`**${label}**`);
  });
});

test("the limits are the real ones", () => {
  expect(doc).toContain(`You can keep ${MAX_TEMPLATES} designs`);
  expect(doc).toContain(`A design can have ${MAX_FIELDS} of them`);
});
test.each(TEXTS.slice(1))("$file: what it tells to write is understood", ({ text }) => {
  const table = text.split("\n").filter((l) => /^\| .*\{\{/.test(l) && !/labels\.for`, /.test(l));
  expect(table.length).toBeGreaterThan(10);
  // {{note}}, {{#logo}} and the rest stand on their own here, so a row name outside its section is fine
  const known = new Set<string>(ROW_NAMES);
  for (const line of table) expect(parseTemplate(line.replace(/\\\|/g, "|")).unknown.filter((n) => !known.has(n) && n !== "."), line).toEqual([]);
});
