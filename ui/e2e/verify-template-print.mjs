// Sheet designs on paper, with the production page and the local host mock: a design uploaded in Settings, a quote's own design,
// row name, material, color and photo typed in the preview, saved on Print, and a 45-row PDF of every design.
// node ui/e2e/verify-template-print.mjs ui/dist/index.html dist/audit-hostmock/hostmock.js dist/template-print
// The PDFs stay in the last folder, to be looked at: this checks what is on the sheet and that it takes the pages it should.
// It runs Chrome from its command line (--print-to-pdf), not over DevTools: that also works from WSL with the Windows Chrome
// (CHROME="/mnt/c/Program Files/Google/Chrome/Application/chrome.exe"), whose DevTools port WSL cannot reach.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { FLAGS, acquireSlot, findChrome } from "@orca-plugins/ui-foundation/testing/chrome.mjs";

const [, , html, mock, outDir] = process.argv;
const out = resolve(outDir);
mkdirSync(out, { recursive: true });
const chrome = findChrome();
const windows = chrome.startsWith("/mnt/") && chrome.endsWith(".exe");
const native = (path) => (windows ? execFileSync("wslpath", ["-w", path], { encoding: "utf8" }).trim() : path);
const urlOf = (path) => (windows ? "file:" + native(path).replaceAll("\\", "/") : pathToFileURL(path).href);

const ROWS = 45;
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const UPLOAD = `<!doctype html><html><head><style>@page{margin:10mm} :root{--c:{{accent}}} body{font-family:serif;padding:20px} h1{color:var(--c)} table{width:100%} td{padding:8px} tr{break-inside:avoid}</style>
<script>window.ran = 1</script></head><body onload="window.ran = 1">{{#logo}}<img src="{{logo}}" width="60">{{/logo}}<h1>{{shop}}</h1><p>{{heading}}</p>
<table><tbody>{{#rows}}<tr class="row"><td>{{#photo}}<img src="{{photo}}" width="40">{{/photo}}{{label}} {{material}} {{color}}</td><td>{{amount}}</td></tr>{{/rows}}</tbody></table>
<p>{{total}}</p><p>{{field:Warranty|30 days}}</p><img src="x" onerror="window.ran = 1"></body></html>`;

/** Runs in the page. Clicks through as a person would, and leaves what it saw in a <meta> for --dump-dom. */
function drive({ design, rows, pixel, upload }) {
  window.__opcInstall("presetPrices");
  const deliver = window.__orcaDispatch, post = window.orca.postMessage.bind(window.orca);
  const seen = { errors: [], prints: 0, saved: null };
  window.__orcaDispatch = (res) => {
    if (res.data?.host) {
      const { settings, quotes } = res.data;
      settings.language = "en";
      settings.sheet = { ...settings.sheet, shopName: "Sample Shop", footer: "Thank you", accent: "#0B6E69", logo: `data:image/png;base64,${pixel}` };
      for (const q of quotes) {
        const [input] = q.input.plates, plate = q.plates.find((p) => p.index === input.index);
        q.input.plates = Array.from({ length: rows }, (_, index) => ({ ...input, index, name: `Part ${index + 1}` }));
        q.plates = q.input.plates.map(({ index, name }) => ({ ...plate, index, name }));
      }
    }
    deliver(res);
  };
  window.orca.postMessage = (msg) => { if (msg.cmd === "save_quotes") seen.saved = JSON.parse(JSON.stringify(msg.args.quotes)); post(msg); };
  window.print = () => { seen.prints += 1; };
  window.addEventListener("error", (e) => seen.errors.push(e.message));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = (el) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const until = async (find, what) => { for (let i = 0; i < 200; i++) { const v = find(); if (v) return v; await wait(25); } throw new Error(`timeout: ${what}`); };
  const click = async (label, sel = "button,[role=tab],a") => { (await until(() => [...document.querySelectorAll(sel)].find((b) => text(b).replace(/ \d+$/, "") === label), label)).click(); await wait(100); };
  const field = (root, label) => document.getElementById([...root.querySelectorAll("label")].find((l) => text(l) === label).htmlFor);
  const type = async (el, value) => { el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); await wait(20); };
  const give = async (sel, file) => { const el = document.querySelector(sel), list = new DataTransfer(); list.items.add(file); el.files = list.files; el.dispatchEvent(new Event("change", { bubbles: true })); await wait(500); };
  window.addEventListener("load", async () => {
    try {
      await until(() => document.querySelector("#plates-title"), "ready");
      if (design === "Uploaded") {
        await click("Settings");
        await click("Quote sheet");
        await until(() => document.querySelector("[data-testid=design-file]"), "gallery");
        await give("[data-testid=design-file]", new File([upload], "Uploaded.html", { type: "text/html" }));
      }
      await click("Quotes");
      (await until(() => document.querySelector("[data-quote-title]"), "quote")).click();
      (await until(() => document.querySelector("[data-testid=print]"), "print")).click();
      const desk = await until(() => document.querySelector(".desk"), "preview");
      await click("Itemized");
      document.querySelector(".qd .oui-select").click();
      await wait(200);
      await click(design, "[role=option]");
      document.querySelector("[data-testid=fill-details]").click();
      await wait(50);
      const row = document.querySelector(".qd-row");
      await type(field(row, "Name on the quote"), "Renamed part");
      [...row.querySelectorAll("button")].find((b) => text(b) === "Add photo").click();
      await give("[data-testid=photo-file]", new File([Uint8Array.from(atob(pixel), (c) => c.charCodeAt(0))], "p.png", { type: "image/png" }));
      await click("Print or save PDF");
      await until(() => seen.prints, "print dialog");
      const sheet = desk.querySelector(".quote-sheet");
      const body = sheet.shadowRoot?.querySelector("body") ?? sheet;
      seen.text = text(body);
      seen.images = body.querySelectorAll("img").length;
      seen.ran = window.ran ?? null;
      seen.wide = document.documentElement.scrollWidth > innerWidth;
    } catch (e) { seen.errors.push(String(e.message)); }
    const meta = document.createElement("meta");
    meta.name = "seen";
    meta.content = encodeURIComponent(JSON.stringify(seen));
    document.head.append(meta);
  });
}

const script = (code) => `<script>${code.replaceAll("</script", "<\\/script")}</script>`;
const page = readFileSync(html, "utf8"), host = readFileSync(mock, "utf8"), at = page.indexOf("<script");
const slot = await acquireSlot();
const profile = mkdtempSync(join(out, "orca-page-test-"));
const run = (file, ...args) => {
  const r = spawnSync(chrome, [...FLAGS.filter((f) => !f.startsWith("--remote-debugging")), "--disable-gpu", "--window-size=1280,900", "--virtual-time-budget=30000", `--user-data-dir=${native(profile)}`, ...args, urlOf(file)], { encoding: "utf8", maxBuffer: 1 << 28, timeout: 120_000 });
  if (r.error) throw r.error;
  return r.stdout;
};
try {
  // How many pages 45 rows take, at least and at most: fewer means the sheet was cut, more means something else printed with it.
  for (const [design, least, most] of [["Classic", 3, 5], ["Modern", 4, 7], ["Compact", 2, 3], ["Uploaded", 2, 4]]) {
    const file = join(out, `${design}.html`), pdf = join(out, `${design}.pdf`);
    writeFileSync(file, page.slice(0, at) + script(host) + script(`(${drive})(${JSON.stringify({ design, rows: ROWS, pixel: PIXEL, upload: UPLOAD })})`) + page.slice(at));
    const meta = /<meta name="seen" content="([^"]*)"/.exec(run(file, "--dump-dom"));
    assert(meta, `${design}: the page did not finish`);
    const seen = JSON.parse(decodeURIComponent(meta[1]));
    assert.deepEqual(seen.errors, [], design);
    assert.equal(seen.prints, 1, `${design}: print dialog`);
    assert.equal(seen.ran, null, `${design}: a design ran code`);
    assert.equal(seen.wide, false, `${design}: the page scrolls sideways`);
    assert.equal(seen.images, 2, `${design}: logo and photo`);
    assert.match(seen.text, /Renamed part/);
    for (let n = 2; n <= ROWS; n++) assert(seen.text.includes(`Part ${n}`), `${design}: row ${n}`);
    const details = seen.saved.find((q) => q.details)?.details;
    assert.equal(details.rows[0].label, "Renamed part");
    assert(details.rows[0].material && details.rows[0].color, `${design}: filled in from the slice`);
    assert.match(details.rows[0].photo, /^p-/);
    assert(!JSON.stringify(seen.saved).includes("base64"), `${design}: a photo inside the quotes file`);
    run(file, "--no-pdf-header-footer", `--print-to-pdf=${native(pdf)}`);
    const pages = (readFileSync(pdf, "latin1").match(/\/Type\s*\/Page\b/g) ?? []).length;
    assert(pages >= least && pages <= most, `${design}: ${pages} pages`);
    rmSync(file);
    console.log(design, "OK,", pages, "pages:", pdf);
  }
} finally {
  slot.release();
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
