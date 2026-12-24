// A clean design in a shadow root: its styles stay in it, the page's stay out, and it still prints and breaks across pages with
// the page itself (an iframe would be cut at the first sheet: window.print() prints this window).
import { sanitizeSheet } from "./sanitize";

/** `all: initial` cuts what the page would pass down. On screen the transform makes this box the frame of anything `position:
 *  fixed`, so a design cannot cover the app; on paper fixed keeps its meaning (a footer on every page). */
const HOST_CSS = ":host{all:initial;display:block}@media screen{:host{transform:translateZ(0);overflow:auto}}";

/** Put rendered HTML in `root`. Returns the rules that do nothing in a shadow root and belong in the document. */
export function mountSheet(root: ShadowRoot, html: string): { page: string; fonts: string } {
  const { doc } = sanitizeSheet(html);
  for (const s of doc.querySelectorAll("style")) s.textContent = (s.textContent ?? "").replace(/:root\b/g, "html"); // the only :root is the page's
  const base = document.createElement("style");
  base.textContent = HOST_CSS;
  root.replaceChildren(base, document.importNode(doc.documentElement, true));
  const out = { page: "", fonts: "" };
  for (const s of root.querySelectorAll("style")) {
    for (const { cssText } of s.sheet?.cssRules ?? []) {
      if (/^@page\b/.test(cssText)) out.page += `${cssText}\n`;
      else if (/^@font-face\b/.test(cssText)) out.fonts += `${cssText}\n`;
    }
  }
  return out;
}

/** Resolves when every picture of the sheet on screen can be painted: a print dialog does not wait for them. */
export async function sheetPainted(scope: ParentNode = document): Promise<void> {
  const images = [...scope.querySelectorAll<HTMLElement>(".quote-sheet")].flatMap((el) => [...(el.shadowRoot ?? el).querySelectorAll("img")]);
  await Promise.all(images.map((img) => img.decode?.().catch(() => undefined)));
}
