// The READMEs quote these page strings word for word: when one changes, the README sentence has to change with it (CALC-007).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { setLocale, t } from "../src/i18n";
import { messages, type MessageKey } from "../src/i18n/messages";
import { derived, patchDefaults, saveProduct, setPlates, setRow } from "../src/state/store";
import { plate, sale } from "./saleKit";

const read = (name: string): string => readFileSync(join(process.cwd(), "..", name), "utf8");
const QUOTED: MessageKey[] = ["match.pricedBy.spool", "match.pricedBy.filament", "req.spooler.notFound", "req.spooler.unreadable",
  "req.connected", "field.failureMode.expected_waste", "field.failureMode.plate_waste"];
const BOLD: MessageKey[] = ["items.title", "items.new", "quote.useCurrent", "plates.addManual"];
const TAX_LABELS: MessageKey[] = ["section.tax", "section.sales", "field.taxName", "field.taxRate", "field.taxIncluded", "field.taxShipping", "batch.title", "nav.quotes"];

describe("README wording", () => {
  for (const [file, lang] of [["README.md", 0], ["README.pt-BR.md", 1]] as const) {
    test(`${file} quotes the page's current strings`, () => {
      const readme = read(file);
      for (const key of QUOTED) {
        const row = messages[key] as readonly string[];
        expect(readme, key).toContain(`"${row[lang] ?? row[0]}"`);
      }
      for (const key of BOLD) {
        const row = messages[key] as readonly string[];
        expect(readme, key).toContain(`**${row[lang] ?? row[0]}**`);
      }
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

// "How do I quote something made of several parts?" and "What happens when a plate makes more pieces than the order needs?"
describe.each([["README.md", ".", "$", "en"], ["README.pt-BR.md", ",", "R$ ", "pt-BR"]] as const)("%s: the worked examples are what the calculator gives", (file, dec, sign, lang) => {
  const text = read(file), says = (minor: number): string => `${sign}${(minor / 100).toFixed(2).replace(".", dec)}`;
  /** Plates of one material and nothing else to pay, at the given cost, with `pieces` of one part each. */
  const order = (plates: [cost: number, key: string, pieces: number][], markup: number): void => {
    sale();
    setPlates(plates.map(([cost, key, pieces], index) => ({ ...plate(1000, cost / 100), index, parts: [{ key, name: key, pieces, volumeMm3: null }] })));
    patchDefaults({ targetMarkupBp: markup });
  };
  const row = (id: string) => { const r = derived.value.result; if (!r.ok) throw new Error("expected a price"); const x = r.items!.find((k) => k.id === id)!, c = x.channels[0]!; if (!c.ok) throw new Error("no price"); return { x, c }; };
  test("a product with parts of two plates", () => {
    order([[1200, "side", 12], [900, "base", 6]], 5000);
    saveProduct({ id: "prod:o", name: "Desk organizer", quantity: 10, of: [{ key: "side", name: "side", units: 2 }, { key: "base", name: "base", units: 1 }] });
    const { x, c } = row("prod:o");
    expect([x.parts.map((p) => p.cost), x.unitCost, c.price, c.orderTotal, c.orderProfit]).toEqual([[100, 150], 350, 525, 5250, 1750]);
    const [side, base] = lang === "en" ? ["$1 a side", "$1.50 a base"] : ["R$ 1,00 por lateral", "R$ 1,50 por base"];
    for (const said of [side, base, says(x.unitCost), says(c.price), says(c.orderTotal), says(c.orderProfit)]) expect(text).toContain(said);
  });
  test("3 pieces of a plate of 10 pay for 3", () => {
    order([[200, "hook", 10]], 0);
    setRow("part:hook", { quantity: 3 });
    expect(row("part:hook").x.orderCost).toBe(60);
    expect(text).toMatch(lang === "en" ? /\$2 plate makes 10 pieces, 3 of them cost \$0\.60/ : /R\$ 2,00 rende 10 peças, 3 delas custam R\$ 0,60/);
  });
});
