// The READMEs quote these page strings word for word: when one changes, the README sentence has to change with it (CALC-007).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { setLocale, t } from "../src/i18n";
import { messages, type MessageKey } from "../src/i18n/messages";
import { derived, patchDefaults, setPlates } from "../src/state/store";
import { plate, sale } from "./saleKit";

const read = (name: string): string => readFileSync(join(process.cwd(), "..", name), "utf8");
const QUOTED: MessageKey[] = ["match.pricedBy.spool", "match.pricedBy.filament", "req.spooler.notFound", "req.spooler.unreadable",
  "req.connected", "field.failureMode.expected_waste", "field.failureMode.plate_waste"];
const TAX_LABELS: MessageKey[] = ["section.tax", "section.sales", "field.taxName", "field.taxRate", "field.taxIncluded", "field.taxShipping", "batch.title", "nav.quotes"];
const withSpares = (text: string): string => text.split(":")[0];

describe("README wording", () => {
  for (const [file, lang] of [["README.md", 0], ["README.pt-BR.md", 1]] as const) {
    test(`${file} quotes the page's current strings`, () => {
      const readme = read(file);
      for (const key of QUOTED) {
        const row = messages[key] as readonly string[];
        expect(readme, key).toContain(`"${row[lang] ?? row[0]}"`);
      }
      const row = messages["price.withSpares"] as readonly string[];
      expect(readme).toContain(`"${withSpares(row[lang] ?? row[0])}"`);
    });
  }
});

describe.each([["README.md", "en", "Taxes", ","], ["README.pt-BR.md", "pt-BR", "Impostos", "."]] as const)("%s: taxes", (file, lang, title, group) => {
  const text = read(file).split(`\n## 🧮 ${title}\n`)[1]!.split("\n## ")[0]!;
  test("the fields and places it names are the page's", () => {
    setLocale(lang);
    for (const key of TAX_LABELS) expect(text, key).toContain(`**${t(key)}**`);
    for (const g of ["settings.group.pricing", "settings.group.channels"] as const) expect(text).toContain(`**${t("nav.settings")} › ${t(g)}**`);
    expect(text).toContain(t("sheet.taxOnSubtotal", { tax: "" }).trim());
    setLocale("en");
  });
  test("its example is what the calculator gives, both ways", () => {
    const n = (minor: number): string => String(minor / 100).replace(/(\d)(?=(\d{3})+$)/g, `$1${group}`);
    const rows = [false, true].map((included) => {
      sale();
      const each = included ? 121_000 : 100_000; // materials, and the same again of labor
      setPlates([plate(1000, each / 100)]);
      patchDefaults({ targetMarkupBp: 10_000, laborMinutes: 60, laborPerHourMinor: each, tax: { name: "IVA", bp: 2100, included, shipping: true } });
      const r = derived.value.result, s = derived.value.selected;
      if (!r.ok || !s?.ok) throw new Error("expected a price");
      expect(r.unitCostAtQuantity).toBe(2 * each);
      return { each: n(each), price: n(s.price), tax: n(s.salesTax), total: n(s.grandTotal), profit: n(s.profit) };
    });
    const [added, inside] = rows as [(typeof rows)[number], (typeof rows)[number]];
    expect(text.split(`| ${added.each} | ${inside.each} |`)).toHaveLength(3); // materials and labor
    expect(text).toContain(`| ${added.price} | ${inside.price} |`);
    expect(text).toContain(`| + ${added.tax} | ${inside.tax} `);
    expect(text).toContain(`| **${added.total}** | **${inside.total}** |`);
    expect(text).toContain(`| ${added.profit} | ${inside.profit}, `);
  });
});
