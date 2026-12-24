// A design is a file from anywhere (a shop's own work, a download, an AI's answer) shown inside the page that holds window.orca.
// The page's policy allows inline script, so nothing that can run, load or navigate may reach the DOM: the rendered text is parsed
// in an inert document and only listed tags and attributes stay. The exported file gets the same tree plus a policy of its own.
import { esc } from "../quoteExport";

const HTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const words = (s: string): Set<string> => new Set(s.split(" "));
const HTML_TAGS = words("html head body style title main header footer section article aside nav div span p br hr wbr h1 h2 h3 h4 h5 h6 strong b em i u s small sub sup mark del ins abbr time address blockquote q cite pre code ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr th td img figure figcaption center font a label");
const SVG_TAGS = words("svg g path rect circle ellipse line polyline polygon text tspan defs lineargradient radialgradient stop clippath mask pattern title desc");
/** Gone with everything inside. Any other unlisted tag only loses its own brackets, so its text stays. */
const DROP = words("script iframe frame frameset object embed applet link base meta form input button select textarea option audio video source track canvas template noscript portal dialog style math foreignobject use image animate set animatemotion animatetransform");
const ATTRS = words("class id style title lang dir role alt width height align valign colspan rowspan span scope start reversed value border cellpadding cellspacing bgcolor color face size hidden datetime xmlns viewbox d fill fill-opacity fill-rule clip-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset stroke-opacity opacity transform x y x1 y1 x2 y2 cx cy r rx ry dx dy points offset stop-color stop-opacity gradientunits gradienttransform patternunits patterntransform clippathunits maskunits clip-path mask preserveaspectratio text-anchor dominant-baseline font-family font-size font-weight font-style letter-spacing");
/** Normal in any HTML file and meaningless here: dropped without a word to the user. */
const QUIET = words("meta title base");
const IMAGE = /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i;
const LOCAL_URL = /^(#|data:(image|font|application\/(x-)?font)[-/a-z0-9+.]*[;,])/i;

/** No @import, and url() only for data: and for #ids of the same sheet. The policy of the page and of the exported file is
 *  what really stops a request (CSS has escapes this does not read); this keeps the file clean and tells the user. */
export function cleanCss(css: string, removed: Set<string>): string {
  return css
    .replace(/@import\b[^;]*;?/gi, () => { removed.add("@import"); return ""; })
    .replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/gi, (all, a?: string, b?: string, c?: string) => {
      if (LOCAL_URL.test((a ?? b ?? c ?? "").trim())) return all;
      removed.add("url()");
      return "none";
    });
}

function cleanElement(el: Element, removed: Set<string>): void {
  const tag = el.localName.toLowerCase();
  for (const { name, value } of Array.from(el.attributes)) { // a copy: the list shrinks as attributes go
    const key = name.toLowerCase();
    if (key === "style") { el.setAttribute(name, cleanCss(value, removed)); continue; }
    if (key === "src" && tag === "img") {
      if (IMAGE.test(value.trim())) continue;
      if (value.trim()) removed.add("src=\"…\"");
      el.remove(); // an empty or refused image would print as a broken one
      return;
    }
    if ((ATTRS.has(key) && !/url\(\s*["']?\s*(?!#)/i.test(value)) || /^(aria|data)-[a-z0-9-]+$/.test(key)) continue;
    el.removeAttribute(name);
    removed.add(key);
  }
}

/** Rendered design -> an inert document holding only what may be shown, and the names of what was taken out. */
export function sanitizeSheet(html: string): { doc: Document; removed: string[] } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const removed = new Set<string>();
  const walk = (parent: Element): void => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 3) continue;
      if (node.nodeType !== 1) { node.remove(); continue; }
      const el = node as Element;
      const tag = el.localName.toLowerCase();
      const ok = el.namespaceURI === HTML_NS ? HTML_TAGS.has(tag) : el.namespaceURI === SVG_NS && SVG_TAGS.has(tag);
      if (ok) {
        cleanElement(el, removed);
        if (tag === "style") el.textContent = cleanCss(el.textContent ?? "", removed);
        else walk(el);
        continue;
      }
      if (!QUIET.has(tag)) removed.add(`<${tag}>`);
      if (DROP.has(tag) || el.namespaceURI !== HTML_NS) { el.remove(); continue; }
      walk(el);
      el.replaceWith(...el.childNodes);
    }
  };
  cleanElement(doc.documentElement, removed);
  walk(doc.documentElement);
  if (!doc.body) doc.documentElement.append(doc.createElement("body")); // a frameset page has none left
  return { doc, removed: [...removed] };
}

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

/** The clean document as a file of its own: no script can run in it and nothing is fetched, whatever the design tried. */
export function standaloneHtml(html: string, lang: string, title: string): string {
  const { doc } = sanitizeSheet(html);
  doc.querySelectorAll("head > title").forEach((n) => n.remove());
  const root = doc.documentElement;
  const cls = root.getAttribute("class"), style = root.getAttribute("style");
  return `<!doctype html><html lang="${esc(lang)}"${cls ? ` class="${esc(cls)}"` : ""}${style ? ` style="${esc(style)}"` : ""}><head><meta charset="utf-8">`
    + `<meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>`
    + `${doc.head.innerHTML}</head>${doc.body.outerHTML}</html>`;
}
