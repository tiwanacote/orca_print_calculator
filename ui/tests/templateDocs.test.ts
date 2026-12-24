// docs/quote-templates.md against the engine: every name it promises exists, none is missing, and its example is a working design.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { sampleSheetModel } from "../src/quoteExport";
import { defaultSettings } from "../src/state/defaults";
import { LABEL_NAMES, MAX_FIELDS, ROW_NAMES, TOP_NAMES, parseTemplate } from "../src/template/engine";
import { sanitizeSheet } from "../src/template/sanitize";
import { drawSheet } from "../src/template/view";
import { MAX_TEMPLATES } from "../src/state/templates";

const doc = readFileSync("../docs/quote-templates.md", "utf8");
test("every name is documented, with the real limits", () => {
  for (const n of [...TOP_NAMES, ...ROW_NAMES, ...LABEL_NAMES]) expect(doc, n).toMatch(new RegExp(`\`${n}\`|\\{\\{#${n}\\}\\}`));
  expect(doc).toContain(`You can keep ${MAX_TEMPLATES} designs`);
  expect(doc).toContain(`A design can have ${MAX_FIELDS} of them`);
});
test("the example works as it is", () => {
  const example = doc.split("## Example")[1]!.split("```html")[1]!.split("```")[0]!;
  expect(parseTemplate(example)).toMatchObject({ unknown: [], error: null, fields: [{ name: "Warranty", fallback: "30 days against printing defects" }] });
  const { doc: page, removed } = sanitizeSheet(drawSheet(sampleSheetModel({ ...defaultSettings("USD", "Direct").sheet, shopName: "Sample Shop" }, "USD"), example));
  expect(removed).toEqual([]);
  expect(page.querySelectorAll("tr")).toHaveLength(1);
  expect(page.querySelector("h1")!.textContent).toBe("Sample Shop");
  expect(page.querySelector("td[align=right]")!.textContent).not.toBe("");
});
