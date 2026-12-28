// What the page carries and what is shipped next to it: English in the page, every other language a file of its own.
import { expect, test } from "vitest";
import english from "../src/i18n/catalog";
import { languages } from "../src/i18n/languages";
import { column } from "../src/i18n/messages";
import { LOCALES } from "../src/i18n";

test("the page carries English and nothing else", () => {
  expect(english).toEqual(column(0));
});
test("every other language the plugin offers has a file", () => {
  expect(["en", ...Object.keys(languages)].sort()).toEqual([...LOCALES].sort());
});
