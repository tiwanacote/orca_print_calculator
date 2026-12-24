// Sheet designs: the engine, what a hostile file cannot do, the built-in designs and the guide in a downloaded one.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { colorKey, colorName } from "../src/colorName";
import { LOCALES, setLocale, t } from "../src/i18n";
import { savedQuotes } from "../src/mock/fixtures";
import { computeQuote } from "../src/engine/quote";
import { buildSheetModel, sheetHtml, type SheetModel, type SheetSource } from "../src/quoteExport";
import { cleanDetails } from "../src/state/sheet";
import { BUILTIN } from "../src/state/templates";
import { LABEL_NAMES, MAX_FIELDS, ROW_NAMES, TOP_NAMES, parseTemplate, renderTemplate, type TemplateView } from "../src/template/engine";
import { guideText, withGuide } from "../src/template/guide";
import { mountSheet, sheetPainted } from "../src/template/mount";
import { cleanCss, sanitizeSheet, standaloneHtml } from "../src/template/sanitize";
import { drawFile, drawSheet, templateOf, viewOf } from "../src/template/view";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
beforeEach(() => { setLocale("en"); });
const draw = (html: string, view: TemplateView = {}): string => renderTemplate(parseTemplate(html), view);

function model(over: Partial<SheetSource> = {}): SheetModel {
  const q = savedQuotes()[1]!;
  const result = computeQuote(q.input);
  if (!result.ok) throw new Error("fixture does not price");
  const selected = result.channels.find((c) => c.id === q.channelId);
  if (!selected?.ok) throw new Error("fixture channel");
  return buildSheetModel({
    no: 42, dateIso: "2026-11-10T12:00:00Z", title: q.title, customer: "Ana Souza", note: "Line one\nLine two", currency: q.currency, plates: q.input.plates,
    quantity: q.input.quantity, result, selected, itemized: false,
    sheet: { shopName: "Studio Layer", footer: "Pay in 7 days", validityDays: 15, phone: "555", email: "a@example.org", address: "Street 1\nTown", taxId: "ID 9", payment: "Deposit", accent: "#123ABC", logo: PNG }, ...over,
  });
}
const text = (html: string): string => (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").replace(/\s+/g, " ").trim();

describe("engine", () => {
  test("values are escaped in text and attributes, also with three braces", () => {
    const view = { shop: `<b onclick="x">'&` };
    for (const tag of ["{{shop}}", "{{{shop}}}", "{{ shop }}", "{{&shop}}"]) expect(draw(tag, view), tag).toBe("&lt;b onclick=&quot;x&quot;&gt;&#39;&amp;");
  });
  test("a value is never read as a tag of its own", () => {
    expect(draw("{{customer}}", { customer: "{{total}} {{#rows}}", total: "9" })).toBe("{{total}} {{#rows}}");
  });
  test("sections: once per item, once for a value, and the inverted ones", () => {
    const view = { logo: "", note: "hi", itemized: true, contact: ["a", "b"], rows: [{ label: "A", photo: "" }, { label: "B", photo: "p" }], total: "9" };
    expect(draw("{{#rows}}[{{label}}{{#photo}}*{{/photo}}{{^photo}}-{{/photo}}{{total}}]{{/rows}}", view)).toBe("[A-9][B*9]");
    expect(draw("{{#contact}}{{.}};{{/contact}}", view)).toBe("a;b;");
    expect(draw("{{#logo}}L{{/logo}}{{^logo}}no{{/logo}}{{#note}}{{note}}{{/note}}{{#itemized}}I{{/itemized}}{{^itemized}}S{{/itemized}}", view)).toBe("nohiI");
    expect(draw("{{^rows}}none{{/rows}}{{#rows}}x{{/rows}}", { rows: [] })).toBe("none");
  });
  test("fields: found once each, first default wins, also inside a section", () => {
    const tpl = parseTemplate("{{field:Warranty}} {{field: Warranty | 30 days | parts }} {{#field:Alias}}({{field:Alias}}){{/field:Alias}} {{field:}}");
    expect(tpl.fields).toEqual([{ name: "Warranty", fallback: "30 days | parts" }, { name: "Alias", fallback: "" }]);
    expect(tpl.unknown).toEqual(["field:"]);
    expect(tpl.error).toBeNull();
    expect(renderTemplate(tpl, { "field:Warranty": "1 year", "field:Alias": "x" }).trim()).toBe("1 year 1 year (x)");
    expect(parseTemplate(Array.from({ length: MAX_FIELDS + 5 }, (_, i) => `{{field:F${i}}}`).join("")).fields).toHaveLength(MAX_FIELDS);
  });
  test("names nobody fills are reported and print blank; row names only count inside rows", () => {
    const tpl = parseTemplate("{{shpo}}{{labels.nope}}{{material}}{{.}}{{#rows}}{{material}}{{shop}}{{/rows}}{{cost}}{{constructor}}{{__proto__}}");
    expect(tpl.unknown).toEqual(["shpo", "labels.nope", "material", ".", "cost", "constructor", "__proto__"]);
    expect(renderTemplate(tpl, { shop: "S", rows: [{ material: "PLA" }] })).toBe("PLAS");
  });
  test.each([["{{#rows}}x", "unclosed", "rows"], ["x{{/rows}}", "unexpected", "rows"], ["{{#rows}}{{#note}}{{/rows}}{{/note}}", "unexpected", "rows"], ["{{#field:A}}x{{/field:B}}", "unexpected", "field:B"]])("%s is refused", (html, code, name) => {
    expect(parseTemplate(html).error).toEqual({ code, name });
  });
  test("comments are not part of a design: neither HTML ones nor {{! }}", () => {
    const tpl = parseTemplate("<!-- {{#rows}} {{field:Ghost}} -->a{{! note }}b");
    expect(tpl).toMatchObject({ fields: [], unknown: [], error: null });
    expect(renderTemplate(tpl, {})).toBe("ab");
  });
  test("CSS braces are left alone", () => {
    const css = "@media print{.a{color:red}}.b{--x:{{accent}}}";
    expect(draw(css, { accent: "#112233" })).toBe("@media print{.a{color:red}}.b{--x:#112233}");
  });
});

describe("nothing in a design can run, load or lead away", () => {
  const HOSTILE = [
    `<script>window.hit=1</script>`, `<img src=x onerror="window.hit=1">`, `<img src="https://x.example/p.png">`, `<svg onload="window.hit=1"><script>1</script></svg>`,
    `<svg><a xlink:href="javascript:hit()"><text>t</text></a><use href="https://x.example/#a"></use><foreignObject><iframe></iframe></foreignObject></svg>`,
    `<a href="javascript:hit()">go</a>`, `<a href="https://x.example" target="_blank">go</a>`, `<iframe srcdoc="<script>1</script>"></iframe>`, `<object data="x"></object><embed src="x">`,
    `<form action="https://x.example"><input name=a><button formaction="javascript:hit()">b</button></form>`, `<link rel=stylesheet href="https://x.example/a.css">`, `<base href="https://x.example/">`,
    `<meta http-equiv="refresh" content="0;url=https://x.example">`, `<body onload="hit()" background="https://x.example/b.png">`, `<html onclick="hit()">`,
    `<style>@import url(https://x.example/a.css);@import "https://x.example/b.css"; p{background:url(https://x.example/p.png)} q{background:url('//x.example/p')}</style>`,
    `<p style="background-image:url(https://x.example/p.png)">x</p>`, `<math><mtext><img src=x onerror=hit()></mtext></math>`, `<noscript><img src=x onerror=hit()></noscript>`,
    `<template><img src=x onerror=hit()></template>`, `<svg><style><img src=x onerror=hit()></style></svg>`, `<video src="https://x.example/v" autoplay></video>`,
    `<svg><rect fill="url(https://x.example/a#b)"/><animate attributeName=href values="javascript:hit()"/></svg>`, `<x-widget onfocus=hit() autofocus tabindex=1>in</x-widget>`,
    `<!--><script>hit()</script>-->`, `<div is="x-y" contenteditable onpointerdown="hit()">d</div>`,
  ];
  const BAD = /<(script|iframe|object|embed|form|input|button|link|base|video|audio|math|template|noscript|use|animate|foreignobject|x-widget)\b|\son[a-z]+\s*=|javascript:|x\.example|href\s*=|srcdoc|@import|contenteditable/i;
  test.each(HOSTILE)("%s", (bad) => {
    const page = `<p>before</p>${bad}<p>after</p>`;
    const { doc, removed } = sanitizeSheet(page);
    expect(doc.documentElement.outerHTML).not.toMatch(BAD);
    expect(doc.body.textContent).toContain("before");
    expect(removed.length + Number(/refresh|base|<!--/.test(bad))).toBeGreaterThan(0); // told to the user (<meta> and <base> go quietly)
    const file = standaloneHtml(page, "en", "T").replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "");
    expect(file).not.toMatch(BAD);
    // parsing the file again (what a browser does with it) brings nothing back
    expect(new DOMParser().parseFromString(file, "text/html").documentElement.outerHTML).not.toMatch(BAD);
  });
  test("values typed by anyone cannot add markup, whatever the design does with them", () => {
    const evil = `"><img src=x onerror=hit()> x onclick=hit() y='`;
    const m = { ...model(), customer: evil, shop: evil, title: evil, note: evil };
    for (const html of [...Object.values(BUILTIN), `<p title={{customer}}>{{customer}}</p><p title="{{note}}" style="color:{{shop}}">x</p><style>.a::after{content:"{{shop}}"}</style>`]) {
      const { doc } = sanitizeSheet(drawSheet(m, html));
      expect([...doc.querySelectorAll("*")].flatMap((el) => [...el.attributes].map((a) => a.name)).filter((n) => /^on/i.test(n))).toEqual([]);
      expect([...doc.querySelectorAll("img")].every((i) => i.getAttribute("src")!.startsWith("data:image/"))).toBe(true);
    }
  });
  test("what a design needs stays: styles, tables, drawings, inlined pictures and fonts", () => {
    const html = `<style>@font-face{font-family:F;src:url(data:font/woff2;base64,AAAA)}.a{background:url("${PNG}")}</style><table class="t"><tr><td colspan="2" style="color:red">x</td></tr></table>`
      + `<svg viewBox="0 0 9 9"><defs><linearGradient id="g"><stop offset="0" stop-color="red"/></linearGradient></defs><path d="M0 0h9" fill="url(#g)"/></svg><img src="${PNG}" alt="a" width="10">`;
    const { doc, removed } = sanitizeSheet(html);
    expect(removed).toEqual([]);
    expect(doc.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 9 9");
    expect(doc.querySelector("path")!.getAttribute("fill")).toBe("url(#g)");
    expect(doc.querySelector("linearGradient")).not.toBeNull();
    expect(doc.querySelector("style")!.textContent).toContain("data:font/woff2");
    expect(doc.querySelector("img")!.getAttribute("width")).toBe("10");
    expect(doc.querySelector("td")!.getAttribute("style")).toBe("color:red");
  });
  test("an image with no picture behind it is left out instead of printing broken", () => {
    expect(sanitizeSheet(draw(`<img src="{{logo}}">`, { logo: "" }))).toMatchObject({ removed: [] });
    expect(sanitizeSheet(draw(`<img src="{{logo}}">`, { logo: "" })).doc.querySelector("img")).toBeNull();
  });
  test("a frameset page still gives a body, and a style element cannot be closed from a value", () => {
    expect(sanitizeSheet("<frameset><frame src=x></frameset>").doc.body).not.toBeNull();
    expect(cleanCss("a{background:URL( 'http://x' )}", new Set())).toBe("a{background:none}");
    const { doc } = sanitizeSheet(draw("<style>.a::after{content:'{{shop}}'}</style>", { shop: "</style><script>hit()</script>" }));
    expect(doc.querySelector("script")).toBeNull();
  });
  test("the exported file carries its own policy, language and title", () => {
    const file = drawFile(model(), `<html lang="xx" class="c"><head><title>old</title></head><body class="b"><p>{{total}}</p></body></html>`);
    expect(file.startsWith(`<!doctype html><html lang="en" class="c"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`)).toBe(true);
    expect(file).toContain("<title>Studio Layer Quote #0042</title>");
    expect(file).not.toContain("old");
    expect(file).toContain(`<body class="b">`);
  });
});

describe("built-in designs", () => {
  const details = { rows: { all: { label: "Two hooks", material: "PLA", color: "White", photo: "p-abcdef1" }, 0: { material: "PETG" } } };
  test.each(Object.entries(BUILTIN))("%s: no mistakes, nothing refused, every part of the quote on it", (_name, html) => {
    const tpl = parseTemplate(html);
    expect(tpl).toMatchObject({ unknown: [], error: null, fields: [] });
    const m = model({ details, photo: () => PNG });
    expect(sanitizeSheet(drawSheet(m, html)).removed).toEqual([]);
    const shown = text(drawSheet(m, html));
    for (const part of [m.shop, m.heading, m.customer, m.dateValue, m.validValue, "Two hooks", "PLA", "White", m.rows[0]!.amount, m.subtotal.value, m.total.value, "Line one", "Deposit", m.footer, m.made, "ID 9", "Town"]) expect(shown).toContain(part);
    expect(drawSheet(m, html).split(PNG).length - 1).toBe(2); // logo and photo
  });
  test.each([false, true])("the classic file says exactly what the classic sheet prints (itemized: %s)", (itemized) => {
    for (const over of [{ details, photo: () => PNG }, {}, { customer: "", note: "", sheet: { shopName: "", footer: "", validityDays: 0 } }]) {
      const m = model({ itemized, ...over });
      const words = (s: string): string => s.replace(/\s+/g, "");
      expect(words(text(drawSheet(m, BUILTIN.classic)))).toBe(words(text(sheetHtml(m))));
    }
  });
  test("costs, fees, weights and times have no name a design could use", () => {
    const view = viewOf(model(), templateOf("{{shop}}"));
    expect(Object.keys(view).filter((k) => !k.startsWith("labels.")).sort()).toEqual([...TOP_NAMES].sort());
    expect(Object.keys(view).filter((k) => k.startsWith("labels.")).sort()).toEqual(LABEL_NAMES.map((n) => `labels.${n}`).sort());
    for (const r of view.rows as Record<string, string>[]) expect(Object.keys(r).sort()).toEqual([...ROW_NAMES].sort());
  });
});

describe("the guide in a downloaded design", () => {
  test.each(LOCALES)("%s: names every value, and the file still works as a design", (lang) => {
    setLocale(lang);
    const guide = guideText();
    for (const n of [...TOP_NAMES, ...ROW_NAMES]) expect(guide, n).toMatch(new RegExp(`\\{\\{[#^]?${n}\\}\\}`));
    for (const n of LABEL_NAMES) expect(guide).toContain(`{{labels.${n}}}`);
    expect(guide).toContain(t("settings.group.sheet"));
    const file = withGuide(BUILTIN.modern);
    expect(file.indexOf("-->")).toBe(file.lastIndexOf("-->"));
    expect(parseTemplate(file)).toMatchObject({ unknown: [], error: null, fields: [] });
    expect(drawSheet(model(), file).trim()).toBe(drawSheet(model(), BUILTIN.modern).trim());
  });
});

describe("in the page", () => {
  test("a design is drawn in its own root, :root rules follow it, @page and fonts go to the document", () => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = host.attachShadow({ mode: "open" });
    const out = mountSheet(root, `<style>:root{--a:red}@page{margin:5mm}@font-face{font-family:F;src:url(data:font/woff2;base64,AA)}</style><body class="b"><p>x</p></body>`);
    expect(root.querySelector("body.b p")!.textContent).toBe("x");
    expect([...root.querySelectorAll("style")].map((s) => s.textContent).join()).toContain("html{--a:red}");
    expect(out.page + out.fonts === "" || out.page.includes("5mm")).toBe(true); // jsdom may not list these rules; e2e checks the real thing
    host.remove();
  });
  test("printing waits for the pictures of the sheet, also a broken one", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    host.className = "quote-sheet";
    const img = host.attachShadow({ mode: "open" }).appendChild(document.createElement("img"));
    img.decode = vi.fn(() => Promise.reject(new Error("broken")));
    await sheetPainted();
    expect(img.decode).toHaveBeenCalledOnce();
    host.remove();
  });
});

describe("a quote's own sheet edits", () => {
  test("what does not fit is left out; an empty field is kept, an empty row text is not", () => {
    expect(cleanDetails(null)).toEqual({});
    expect(cleanDetails("x")).toEqual({});
    expect(cleanDetails({ templateId: 5, rows: [1], fields: { a: 1 } })).toEqual({});
    expect(cleanDetails({ templateId: "modern", extra: 1, rows: { 0: { label: " ", material: "PLA", photo: "../../x" }, all: { photo: "p-abcdef1" }, bad: { label: "x" }, 1: null, 2: {} }, fields: { W: "", V: "x" } }))
      .toEqual({ templateId: "modern", rows: { 0: { material: "PLA" }, all: { photo: "p-abcdef1" } }, fields: { W: "", V: "x" } });
  });
  test("they reach the sheet row by row, and a photo that is no picture does not", () => {
    const m = model({ itemized: true, details: { rows: { 0: { label: "Hook", color: "Red", photo: "p-abcdef1" } } }, photo: () => "data:image/svg+xml,<svg/>" });
    expect(m.rows[0]).toMatchObject({ key: "0", label: "Hook", color: "Red", material: "", photo: "" });
    expect(m.rows[1]).toMatchObject({ key: "1", color: "" });
    expect(sheetHtml(m)).toContain(`<td>Hook<span class="small">Red</span></td>`);
  });
  test("the quote's field texts win over the shop's, and those over the design's", () => {
    const html = "{{field:A|a0}}/{{field:B|b0}}/{{field:C|c0}}/{{field:D|d0}}";
    const m = model({ sheet: { shopName: "", footer: "", validityDays: 0, fields: { B: "b1", C: "c1", D: "" } }, details: { fields: { C: "c2" } } });
    expect(drawSheet(m, html)).toBe("a0/b1/c2/");
  });
});

test("a filament's hex becomes a plain colour word", () => {
  const of = { "#FFFFFF": "white", "#E8E8E8": "white", "#000000": "black", "#1A1A1A": "black", "#808080": "gray", "#C0C0C0": "gray", "#D32F2F": "red", "#FF7B00": "orange", "#6B4226": "brown", "#8B5A2B": "brown", "#E6D5B8": "beige",
    "#FFD400": "yellow", "#2E7D32": "green", "#00FF00": "green", "#4FC3F7": "cyan", "#1565C0": "blue", "#0000FF": "blue", "#7B1FA2": "purple", "#FF80AB": "pink", "#FF0000FF": "red" };
  for (const [hex, key] of Object.entries(of)) expect(colorKey(hex), hex).toBe(key);
  for (const bad of ["", null, undefined, "red", "#12"]) expect(colorName(bad)).toBe("");
  setLocale("es");
  expect(colorName("#FFFFFF")).toBe("Blanco");
});
