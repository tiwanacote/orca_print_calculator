// The drawing of a quote row: one piece of a loose part, or the pieces a product is made of. It stands in for a photo until the
// user picks one. While the plates are OrcaSlicer's it follows them; saving writes it to a file of the quote's, for its sheet and
// for the day it is opened with other plates, or none, in OrcaSlicer.
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import { t } from "../i18n";
import { mainColor, piecesImage, type Take } from "../plateShape";
import { looseId, type QuoteRow } from "./items";
import { withDrawings } from "./sheet";
import { patchDraft, quoteItems, store } from "./store";
import { keepFile, photoData } from "./templates";

/** What has a picture, and the parts it shows: every row, and each part of a product by itself, with the id it has when it is sold loose. */
type Pictured = { id: string; parts: Pick<QuoteRow["parts"][number], "key" | "units" | "plates">[] };
export function pictured(rows: readonly QuoteRow[]): Pictured[] {
  const out = new Map<string, Pictured>(rows.map((r) => [r.id, r]));
  for (const r of rows) for (const p of r.parts) if (!out.has(looseId(p.key))) out.set(looseId(p.key), { id: looseId(p.key), parts: [{ ...p, units: 1 }] });
  return [...out.values()];
}

/** The pieces a row's drawing shows; none when a part of it cannot be drawn: a product with a part missing is not that product. */
export function takesOf(row: Pick<Pictured, "parts"> | undefined): Take[] {
  if (!row || store.draft.frozenPlates) return [];
  const out: Take[] = [];
  for (const { key, units, plates } of row.parts) {
    let left = units;
    for (const p of store.plates) {
      const here = p.shape && plates.includes(p.index) ? Math.min(left, p.parts?.find((x) => x.key === key)?.pieces ?? 0) : 0;
      if (here) { out.push({ shape: p.shape!, part: key, units: here, color: mainColor(p.slots) }); left -= here; }
    }
    if (left === units) return [];
    out[out.length - 1]!.units += left; // the plate is printed more than once
  }
  return out;
}

/** Before a save: the drawing of every row, and of every part of a product, goes to a file, unless it is there already. null when there is nothing to write or forget. */
export function keepDrawings(): Promise<void> | null {
  if (store.draft.frozenPlates) return null; // opened as it was saved, with its own
  const rows = pictured(quoteItems.value.rows).map((r) => ({ id: r.id, takes: takesOf(r) })).filter((r) => r.takes.length);
  if (!rows.length && !Object.values(store.draft.details?.rows ?? {}).some((r) => r.drawing)) return null;
  return (async () => {
    const { gen } = store.draft, kept = new Map<string, string>();
    const done = await Promise.allSettled(rows.map(async ({ id, takes }) => {
      const data = await piecesImage(takes), was = store.draft.details?.rows?.[id]?.drawing;
      if (data) kept.set(id, was && photoData(was) === data ? was : await keepFile("photo", data));
    }));
    if (store.draft.gen === gen) patchDraft({ details: withDrawings(store.draft.details, kept) });
    // the quote is worth more than its pictures: it is saved all the same
    if (done.some((x) => x.status === "rejected")) showToast({ title: t("photo.drawingFailed"), tone: "error" });
  })();
}
