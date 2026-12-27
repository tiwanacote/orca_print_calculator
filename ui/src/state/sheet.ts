// Quote sheet branding: logo and company details (pure rules; the canvas work is in logoFile.ts).
import type { QuoteDetails, RowDetails, SheetBrand, SheetTemplate } from "./types";

// The rule colour of a new quote sheet: the brand's deep green. Only the default: a colour saved in settings.json stays as stored.
export const DEFAULT_ACCENT = "#446600";
export const MAX_LOGO_CHARS = 400_000; // ~300 KB image as a data URI; it rides in settings.json on every save
export const EMPTY_BRAND: SheetBrand = { logo: "", taxId: "", phone: "", email: "", website: "", address: "", payment: "", accent: DEFAULT_ACCENT };

/** Only a raster image we encoded ourselves: no SVG, no remote URL, nothing that can carry markup into the exported HTML. */
export const validLogo = (v: unknown): v is string => v === "" || (typeof v === "string" && v.length <= MAX_LOGO_CHARS && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v));
export const validAccent = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
const text = (max: number) => (v: unknown): boolean => typeof v === "string" && v.length <= max;
export const BRAND_SHAPES: { [K in keyof SheetBrand]: (v: unknown) => boolean } = {
  logo: validLogo, accent: validAccent, taxId: text(40), phone: text(40), email: text(80), website: text(80), address: text(280), payment: text(280),
};

// ---- designs, the fields they add, and what one quote says on its own sheet ----
export const KEPT_ID = /^[a-z0-9-]{8,64}$/; // core.py KEPT_ID
export const TEMPLATE_NAME_MAX = 60;
export const ROW_TEXT_MAX = 120;
const FIELD_MAX = 500;
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isTemplate = (v: unknown): v is SheetTemplate => isRec(v) && typeof v.id === "string" && KEPT_ID.test(v.id) && typeof v.name === "string";

export const DESIGN_SHAPES = {
  templateId: (v: unknown): boolean => typeof v === "string",
  templates: (v: unknown): boolean => Array.isArray(v) && v.every(isTemplate),
  fields: (v: unknown): boolean => isRec(v) && Object.values(v).every((x) => typeof x === "string"),
};

const texts = (v: unknown, max: number): Record<string, string> =>
  Object.fromEntries(Object.entries(isRec(v) ? v : {}).filter((e): e is [string, string] => typeof e[1] === "string").map(([k, x]) => [k, x.slice(0, max)]));

/** A quote's sheet edits from a file of any age or author: what does not fit is left out, never a reason to refuse the quote.
 *  An empty row text means "as calculated", so it is not kept; an empty field text is: it blanks the shop's one. */
export function cleanDetails(raw: unknown): QuoteDetails {
  if (!isRec(raw)) return {};
  const out: QuoteDetails = {};
  if (typeof raw.templateId === "string" && raw.templateId) out.templateId = raw.templateId;
  const rows: Record<string, RowDetails> = {};
  for (const [key, r] of Object.entries(isRec(raw.rows) ? raw.rows : {})) {
    if (!/^(\d{1,6}|all|(part|prod):[a-z0-9:]{1,80})$/.test(key) || !isRec(r)) continue;
    const row: RowDetails = {};
    for (const k of ["label", "material", "color"] as const) if (typeof r[k] === "string" && r[k].trim()) row[k] = r[k].slice(0, ROW_TEXT_MAX);
    for (const k of ["photo", "drawing"] as const) if (typeof r[k] === "string" && KEPT_ID.test(r[k])) row[k] = r[k];
    if (r.noPhoto === true && !row.photo) row.noPhoto = true;
    if (Object.keys(row).length) rows[key] = row;
  }
  if (Object.keys(rows).length) out.rows = rows;
  const fields = texts(raw.fields, FIELD_MAX);
  if (Object.keys(fields).length) out.fields = fields;
  return out;
}

type Details = QuoteDetails | undefined;
const orNone = (d: QuoteDetails): Details => (Object.keys(d).length ? d : undefined);
const withRow = (d: Details, row: string, patch: Partial<RowDetails>): Details => orNone(cleanDetails({ ...d, rows: { ...d?.rows, [row]: { ...d?.rows?.[row], ...patch } } }));
/** The picture the sheet shows on a row: the user's, else the drawing of its pieces. */
export const shownPhoto = (r?: RowDetails): string | undefined => (r?.noPhoto ? undefined : r?.photo ?? r?.drawing);
/** The same sheet edits with another photo on one row. Without `photo` the row goes back to its drawing; with null it has no picture. */
export const withPhoto = (d: Details, row: string, photo?: string | null): Details => withRow(d, row, { photo: photo ?? undefined, noPhoto: photo === null || undefined });
/** The same sheet edits with these drawings (row -> id), and no other. */
export const withDrawings = (d: Details, drawings: ReadonlyMap<string, string>): Details =>
  [...new Set([...Object.keys(d?.rows ?? {}), ...drawings.keys()])].reduce((out, row) => withRow(out, row, { drawing: drawings.get(row) }), d);
/** The same sheet edits without what they say of one row. */
export const withoutRow = (d: Details, row: string): Details => orNone(cleanDetails({ ...d, rows: { ...d?.rows, [row]: undefined } }));
/** Sheet edits just saved from the preview, for the working quote: a photo changed on it since `was` (the quote as it was saved) stays. */
export function keepPhotos(was: Details, draft: Details, saved: Details): Details {
  const now = ({ photo, drawing, noPhoto }: RowDetails = {}): Partial<RowDetails> => ({ photo, drawing, noPhoto });
  return [...new Set([...Object.keys(was?.rows ?? {}), ...Object.keys(draft?.rows ?? {})])]
    .reduce((out, row) => (JSON.stringify(now(was?.rows?.[row])) === JSON.stringify(now(draft?.rows?.[row])) ? out : withRow(out, row, now(draft?.rows?.[row]))), saved);
}
