// The shop's own sheet designs: add from a file, rename, delete with Undo. The gallery in Settings shows them.
import { errorCode } from "../bridge";
import { failText } from "../hostError";
import { t } from "../i18n";
import { liveCurrency, patchSettings, store } from "./store";
import { TEMPLATE_NAME_MAX } from "./sheet";
import { BUILTIN, CLASSIC, MAX_TEMPLATES, MAX_TEMPLATE_BYTES, dropFile, isBuiltin, keepFile, ownTemplates, restoreFile, templateHtml } from "./templates";
import { sampleSheetModel, type SheetModel } from "../quoteExport";
import { sanitizeSheet } from "../template/sanitize";
import { drawSheet, missingTax, templateOf } from "../template/view";
import { withGuide } from "../template/guide";
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import type { SheetTemplate } from "./types";

type Sheet = typeof store.settings.sheet;
const patchSheet = (patch: Partial<Sheet>): void => patchSettings((s) => ({ sheet: { ...s.sheet, ...patch } }));

export const designName = (id: string): string => (isBuiltin(id) ? t(`design.${id}`) : ownTemplates().find((x) => x.id === id)?.name || t("design.untitled"));
export const useDesign = (id: string): void => patchSheet({ templateId: id });
export const renameDesign = (id: string, name: string): void => patchSheet({ templates: ownTemplates().map((x) => (x.id === id ? { ...x, name: name.slice(0, TEMPLATE_NAME_MAX) } : x)) });

/** Why this design is wrong for this sheet's tax, or "" when it shows it. */
export function noTaxText(m: SheetModel, html: string | null): string {
  const tags = missingTax(m, html);
  return tags && t("design.noTax", { tags });
}

const refuse = (title: string): null => { showToast({ title, tone: "error" }); return null; };

/** Add the design in `f` and use it. What was taken out of it, or will print blank, is said once here. */
export async function addDesign(f: File): Promise<string | null> {
  if (!/\.html?$/i.test(f.name) && f.type !== "text/html") return refuse(t("design.error.type"));
  if (f.size > MAX_TEMPLATE_BYTES) return refuse(t("design.error.size"));
  if (ownTemplates().length >= MAX_TEMPLATES) return refuse(t("design.error.many", { max: MAX_TEMPLATES }));
  let html: string;
  try { html = (await f.text()).replace(/^\uFEFF/, ""); } catch { return refuse(t("design.error.read")); }
  if (!html.trim() || html.includes("\0")) return refuse(t("design.error.read"));
  const tpl = templateOf(html);
  if (tpl.error) return refuse(t("design.error.tag", { tag: `{{${tpl.error.name}}}` }));
  // Judge it drawn with a full quote, so that parts shown only for some quotes are looked at too.
  const sample = sampleSheetModel(store.settings.sheet, liveCurrency.value, store.settings.defaults.tax);
  const { removed } = sanitizeSheet(drawSheet(sample, html));
  let id: string;
  try { id = await keepFile("template", html); } catch (e) {
    return refuse(failText(t("design.saveFailed"), errorCode(e), "export"));
  }
  const name = f.name.replace(/\.html?$/i, "").replace(/[_-]+/g, " ").trim().slice(0, TEMPLATE_NAME_MAX) || t("design.untitled");
  patchSheet({ templates: [...ownTemplates(), { id, name }], templateId: id });
  const notes = [
    removed.length ? t("design.cleaned", { list: removed.join(", ") }) : "",
    tpl.unknown.length ? t("design.unknown", { list: tpl.unknown.map((x) => `{{${x}}}`).join(", ") }) : "",
    /\{\{\{?\s*&?\s*total\s*\}\}/.test(html) ? "" : t("design.noTotal"),
    noTaxText(sample, html),
  ].filter(Boolean);
  showToast({ title: t("design.added", { name }), body: notes.join(" ") || undefined, tone: notes.length ? "warn" : undefined, timeout: notes.length ? 0 : undefined });
  return id;
}

/** Take a design off the list. Quotes that chose it print with the shop's default from then on. */
export async function deleteDesign(row: SheetTemplate): Promise<void> {
  const html = templateHtml(row.id), at = ownTemplates().findIndex((x) => x.id === row.id), used = store.settings.sheet.templateId === row.id;
  patchSheet({ templates: ownTemplates().filter((x) => x.id !== row.id), ...(used ? { templateId: CLASSIC } : {}) });
  try { await dropFile("template", row.id); } catch (e) { console.error("delete_file", errorCode(e)); } // off the list either way: a file left behind is harmless
  const undo = async (): Promise<void> => {
    try { await restoreFile("template", row.id, html ?? ""); } catch (e) { refuse(failText(t("design.saveFailed"), errorCode(e), "export")); return; }
    const now = ownTemplates();
    if (!now.some((x) => x.id === row.id)) patchSheet({ templates: [...now.slice(0, at), row, ...now.slice(at)], ...(used ? { templateId: row.id } : {}) });
  };
  showToast({ title: t("design.removed", { name: row.name }), ...(html ? { action: { label: t("common.undo"), run: () => void undo() } } : {}) });
}

/** The design as a file to edit: a built-in one with the guide on top, the shop's own exactly as uploaded. */
export function designFile(id: string): { name: string; text: string } | null {
  const slug = (isBuiltin(id) ? id : designName(id)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "design";
  const text = isBuiltin(id) ? withGuide(BUILTIN[id]) : templateHtml(id);
  return text ? { name: `quote-design-${slug}.html`, text } : null;
}
/** The texts the design in use asks for. */
export const fieldsOf = (id: string) => { const html = templateHtml(id); return html ? templateOf(html).fields : []; };
