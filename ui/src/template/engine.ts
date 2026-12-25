// Quote sheet designs: a small Mustache subset over plain HTML (docs/quote-templates.md).
//   {{shop}}  {{labels.total}}  {{.}}      a value, always HTML-escaped ({{{x}}} too: there is no raw output)
//   {{#rows}}…{{/rows}}  {{^logo}}…{{/logo}}   once per item, or once when there is something (^: when there is nothing)
//   {{field:Warranty|30 days}}              a text of the design's own, edited in Settings and on each quote
//   {{! note }}                             nothing
// A design is data: nothing here evaluates code, and a name that is not in the table below is reported, never looked up elsewhere.
import { esc } from "../quoteExport";

export type TemplateField = { name: string; fallback: string };
export type TemplateError = { code: "unclosed" | "unexpected"; name: string };
type Node = string | { kind: "value"; name: string } | { kind: "section"; name: string; inverted: boolean; body: Node[] };
export type Template = { nodes: Node[]; fields: TemplateField[]; unknown: string[]; error: TemplateError | null };
export type TemplateItem = string | Record<string, string>;
export type TemplateView = Record<string, string | boolean | TemplateItem[]>;

export const TOP_NAMES = ["shop", "logo", "accent", "contact", "taxId", "phone", "email", "website", "address", "heading", "date", "validUntil", "customer",
  "title", "quantity", "rows", "itemized", "subtotal", "shipping", "taxName", "tax", "taxNote", "discountNote", "total", "note", "payment", "footer", "made", "lang"] as const;
export const ROW_NAMES = ["label", "qty", "unit", "amount", "material", "color", "photo"] as const;
export const LABEL_NAMES = ["for", "date", "validUntil", "item", "qty", "unitPrice", "amount", "material", "color", "subtotal", "shipping", "total", "payment"] as const;
const KNOWN = new Set<string>([...TOP_NAMES, ...LABEL_NAMES.map((n) => `labels.${n}`)]);
const IN_ROWS = new Set<string>(ROW_NAMES);

export const MAX_FIELDS = 30;
export const FIELD_NAME_MAX = 60;
export const FIELD_TEXT_MAX = 500;

// {{{x}}} closes with three only when it opened with three: in `.a{color:{{accent}}}` the last brace is the rule's own.
const TAG = /\{\{(?:\{([^{}]*)\}|\s*([#^/!&]?)([^{}]*))\}\}/g;
const FIELD = /^field\s*:\s*/i;
const fieldName = (text: string): string => text.replace(FIELD, "").split("|")[0]!.trim().slice(0, FIELD_NAME_MAX);

/** Everything a design says, read once. Comments go first: the guide in a downloaded design shows tags of its own. */
export function parseTemplate(html: string): Template {
  const source = html.replace(/<!--[\s\S]*?-->/g, "");
  const root: Node[] = [];
  const open: { name: string; body: Node[] }[] = [];
  const fields = new Map<string, string>();
  const unknown = new Set<string>();
  let error: TemplateError | null = null;
  let at = 0;
  const into = (): Node[] => open[open.length - 1]?.body ?? root;
  const nameOf = (raw: string): string => {
    const text = raw.trim();
    if (!FIELD.test(text)) {
      if (text === "." ? !open.some((s) => s.name === "contact") : !KNOWN.has(text) && !(IN_ROWS.has(text) && open.some((s) => s.name === "rows"))) unknown.add(text);
      return text;
    }
    const name = fieldName(text);
    if (!name) { unknown.add(text); return text; }
    const fallback = text.split("|").slice(1).join("|").trim().slice(0, FIELD_TEXT_MAX);
    if (fields.has(name) || fields.size < MAX_FIELDS) fields.set(name, fields.get(name) || fallback);
    return `field:${name}`;
  };
  for (const m of source.matchAll(TAG)) {
    into().push(source.slice(at, m.index));
    at = m.index + m[0].length;
    const sign = m[2], raw = m[1] ?? m[3] ?? "";
    if (sign === "!") continue;
    if (sign === "/") {
      const top = open.pop();
      const name = FIELD.test(raw.trim()) ? `field:${fieldName(raw.trim())}` : raw.trim();
      if (top?.name !== name) { error ??= { code: "unexpected", name }; break; }
      continue;
    }
    const name = nameOf(raw);
    if (sign !== "#" && sign !== "^") { into().push({ kind: "value", name }); continue; }
    const body: Node[] = [];
    into().push({ kind: "section", name, inverted: sign === "^", body });
    open.push({ name, body });
  }
  if (!error && open.length) error = { code: "unclosed", name: open[open.length - 1]!.name };
  into().push(source.slice(at));
  return { nodes: root, fields: [...fields].map(([name, fallback]) => ({ name, fallback })), unknown: [...unknown], error };
}

const own = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** The design with `view` in it, as HTML text. Every value is escaped; sanitize.ts still judges the result before it is shown. */
export function renderTemplate(tpl: Template, view: TemplateView): string {
  const look = (name: string, stack: readonly TemplateItem[]): TemplateView[string] => {
    for (let i = stack.length - 1; i >= 0; i--) {
      const item = stack[i]!;
      if (name === ".") return typeof item === "string" ? item : "";
      if (typeof item !== "string" && own(item, name)) return item[name]!;
    }
    return own(view, name) ? view[name]! : "";
  };
  const draw = (nodes: readonly Node[], stack: readonly TemplateItem[]): string => nodes.map((n) => {
    if (typeof n === "string") return n;
    const value = look(n.name, stack);
    if (n.kind === "value") return typeof value === "string" ? esc(value) : "";
    const some = Array.isArray(value) ? value.length > 0 : !!value;
    if (n.inverted) return some ? "" : draw(n.body, stack);
    if (!some) return "";
    return Array.isArray(value) ? value.map((item) => draw(n.body, [...stack, item])).join("") : draw(n.body, stack);
  }).join("");
  return draw(tpl.nodes, []);
}
