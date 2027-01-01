// The rows of a quote: products and loose parts (engine/items.ts), made from the pieces the host counted on each plate, what the
// user built or typed, and, for the parts nobody touched yet, the "after slicing" setting (Settings.quoteStart). Pure.
//
// A part is known by its key, which survives a new slice of an unchanged model. A manual entry carries a key of its own. A plate
// nobody could count (an older host, a plate Orca could not tell) is one part named after its place, one piece until typed.
// A row the user touches is kept in Draft.rows; the rest are worked out again on every change, so they follow the plates.
import type { QuoteInput, QuoteItem } from "../engine/quote";
import type { Draft, DraftRow, HostPlate, PlateControl, PlatePart, PlateSnapshot, QuoteExtra, QuoteStart } from "./types";

export const MAX_PIECES = 999;
export const ITEM_NAME_MAX = 120;
const OWN = /^plate:(\d+)$/;
/** The key of the one part a plate is when nobody counted its pieces. */
export const ownKey = (index: number): string => `plate:${index}`;
export const isOwn = (key: string): boolean => OWN.test(key);
/** Row ids: a loose part's says which part it is. Both are also row keys of the quote's sheet (state/sheet.ts). */
export const looseId = (key: string): string => `part:${key}`;
export const isProduct = (id: string): boolean => id.startsWith("prod:");
type Plate = HostPlate | PlateSnapshot;

/** The pieces counted on a plate, or null when nobody counted them. */
export function countedParts(p: Plate): PlatePart[] | null {
  if (!p.parts?.length) return null;
  if ("slicedAt" in p) return p.parts.map((x) => ({ key: x.key, name: x.name, pieces: x.pieces, volume: x.volumeMm3 ? Math.max(1, Math.round(x.volumeMm3 * 1000)) : 0 }));
  return (p as PlateSnapshot).parts!;
}
/** The parts of a plate as quoted: the counted ones, else the plate as one part with the pieces typed for it. */
export const plateParts = (p: Plate, ctl?: Pick<PlateControl, "pieces">): PlatePart[] => {
  const parts = countedParts(p);
  return parts ? parts.map((x) => (isOwn(x.key) ? { ...x, pieces: ctl?.pieces ?? x.pieces } : x)) : [{ key: ownKey(p.index), name: p.name ?? "", pieces: ctl?.pieces ?? 1, volume: 0 }];
};

/** A plate as the rows see it. */
export type RowPlate = { index: number; include: boolean; manual: boolean; parts: readonly PlatePart[] };
export type RowPart = { key: string; name: string; units: number; /** No included plate has it. */ missing: boolean; /** The included plates that print it. */ plates: number[]; /** Typed for this part of the product. */ markupBp?: number };
/** `touched`: kept in the draft; the others follow the plates and the setting. */
export type QuoteRow = { id: string; name: string; quantity: number; product: boolean; touched: boolean; /** Typed for the whole row. */ markupBp?: number; parts: RowPart[] };
/** A part the included plates print, and the pieces on them. */
export type OnPlates = { key: string; name: string; pieces: number; plates: number[] };
export type Rows = { rows: QuoteRow[]; parts: OnPlates[]; /** Parts on the included plates that no row takes. */ unquoted: OnPlates[] };

/** A typed markup, or nothing: a row or part without one has no such key. */
const typed = ({ markupBp }: { markupBp?: number }): { markupBp?: number } => (markupBp === undefined ? {} : { markupBp });

export function partsOn(plates: readonly RowPlate[]): OnPlates[] {
  const out = new Map<string, OnPlates>();
  for (const p of plates) if (p.include) for (const x of p.parts) {
    const row = out.get(x.key) ?? { key: x.key, name: x.name, pieces: 0, plates: [] };
    out.set(x.key, { ...row, pieces: row.pieces + x.pieces, plates: [...row.plates, p.index] });
  }
  return [...out.values()];
}

export function quoteRows(plates: readonly RowPlate[], draft: Pick<Draft, "rows" | "out">, start: QuoteStart): Rows {
  const parts = partsOn(plates), on = new Map(parts.map((p) => [p.key, p]));
  const rows: QuoteRow[] = [], taken = new Set(draft.out ?? []), ids = new Set<string>(), opened = new Set<string>();
  const loose = (p: OnPlates, r?: DraftRow): QuoteRow => ({ id: looseId(p.key), name: r?.name ?? p.name, quantity: r?.quantity ?? p.pieces, product: false, touched: !!r, ...typed(r ?? {}), parts: [{ key: p.key, name: p.name, units: 1, missing: false, plates: p.plates }] });
  for (const r of draft.rows ?? []) {
    ids.add(r.id);
    for (const o of r.of) { taken.add(o.key); if (isProduct(r.id)) opened.add(o.key); }
    if (isProduct(r.id)) rows.push({ id: r.id, name: r.name ?? "", quantity: r.quantity ?? 1, product: true, touched: true, ...typed(r), parts: r.of.map((o) => ({ key: o.key, name: on.get(o.key)?.name ?? o.name ?? "", units: o.units, missing: !on.has(o.key), plates: on.get(o.key)?.plates ?? [], ...typed(o) })) });
    else { const p = on.get(r.of[0]?.key ?? ""); if (p) rows.push(loose(p, r)); } // its plate is not in the quote: neither is the part
  }
  for (const p of plates) {
    if (!p.include) continue;
    const rest = p.parts.filter((x) => !taken.has(x.key));
    if (!rest.length) continue;
    if (start === "product" && !p.manual && p.parts.length > 1 && !p.parts.some((x) => opened.has(x.key)) && rest.length === p.parts.length) {
      let id = `prod:${rest[0]!.key}`;
      while (ids.has(id)) id += "x";
      ids.add(id);
      rows.push({ id, name: "", quantity: 1, product: true, touched: false, parts: rest.map((x) => ({ key: x.key, name: x.name, units: x.pieces, missing: false, plates: on.get(x.key)!.plates })) });
    } else if (start !== "empty" || p.manual) rest.forEach((x) => rows.push(loose(on.get(x.key)!)));
    else continue;
    rest.forEach((x) => taken.add(x.key));
  }
  // In the order of the plates, whoever made the row; what shares a first part keeps the product first.
  const place = new Map(parts.map((p, k) => [p.key, k]));
  const at = (r: QuoteRow): number => Math.min(...r.parts.map((p) => place.get(p.key) ?? parts.length));
  const sorted = rows.map((r, k) => ({ r, k, at: at(r) })).sort((a, b) => a.at - b.at || Number(b.r.product) - Number(a.r.product) || a.k - b.k).map((x) => x.r);
  const used = new Set(rows.flatMap((r) => r.parts.map((p) => p.key)));
  return { rows: sorted, parts, unquoted: parts.filter((p) => !used.has(p.key)) };
}

export const toItems = (rows: readonly QuoteRow[]): QuoteItem[] => rows.map((r) => ({ id: r.id, name: r.name, quantity: r.quantity, ...typed(r), of: r.parts.map((p) => ({ key: p.key, units: p.units, ...typed(p) })) }));

const without = <T extends object>(o: T, k: string): T => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k)) as T;
type RowsOf = Pick<Rows, "rows">;
type Edited = Pick<Draft, "rows" | "out">;
/** A row as the draft keeps it. A loose part's untyped name and quantity stay out: they follow the plates. */
const kept = (r: QuoteRow): DraftRow => ({ id: r.id, ...(r.product ? { ...(r.name ? { name: r.name } : {}), quantity: r.quantity } : {}), ...typed(r), of: r.parts.map((p) => ({ key: p.key, name: p.name, units: p.units, ...typed(p) })) });
const put = (rows: readonly DraftRow[] | undefined, row: DraftRow): DraftRow[] => (rows?.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...(rows ?? []), row]);

/** Keep a row as it is now, so that it no longer follows the setting (it was edited, or an extra was assigned to it). */
export function keepRow(draft: Edited, { rows }: RowsOf, id: string): Edited {
  const row = rows.find((r) => r.id === id);
  return !row || row.touched ? draft : { rows: put(draft.rows, kept(row)), out: draft.out };
}
/** A row's typed name or quantity. An empty name goes back to the row's own. */
export function editRow(draft: Edited, now: RowsOf, id: string, patch: { name?: string; quantity?: number }): Edited {
  const d = keepRow(draft, now, id), row = d.rows?.find((r) => r.id === id);
  if (!row) return draft;
  const next = { ...row, ...patch };
  return { ...d, rows: put(d.rows, next.name?.trim() ? { ...next, name: next.name.trim().slice(0, ITEM_NAME_MAX) } : without(next, "name")) };
}
/** Type the markup of a row, or of one part of a product (`key`); null goes back to the one worked out. A row's is for everything in
 *  it: the ones its parts had go. */
export function setMarkup(draft: Edited, now: RowsOf, id: string, bp: number | null, key?: string): Edited {
  const d = keepRow(draft, now, id), row = d.rows?.find((r) => r.id === id);
  if (!row) return draft;
  const own = typed(bp === null ? {} : { markupBp: bp });
  return { ...d, rows: put(d.rows, key === undefined ? { ...without(row, "markupBp"), ...own, of: row.of.map((o) => without(o, "markupBp")) }
    : { ...row, of: row.of.map((o) => (o.key === key ? { ...without(o, "markupBp"), ...own } : o)) }) };
}
export type ProductEdit = { id: string; name: string; quantity: number; of: { key: string; name: string; units: number }[] };
/** Add a product, or change one. The parts it takes stop being loose, unless they were already sold loose beside it. A typed markup
 *  stays: the product's, its parts' and the one a part had when it was loose. */
export function putProduct(draft: Edited, { rows }: RowsOf, p: ProductEdit): Edited {
  const was = rows.find((r) => r.id === p.id), before = new Set(was?.parts.map((x) => x.key));
  const joining = new Set(p.of.map((o) => o.key).filter((k) => !before.has(k)).map(looseId));
  const name = p.name.trim().slice(0, ITEM_NAME_MAX);
  const own = (key: string) => typed((before.has(key) ? was!.parts.find((x) => x.key === key) : rows.find((r) => r.id === looseId(key))) ?? {});
  const row: DraftRow = { id: p.id, ...(name ? { name } : {}), quantity: p.quantity, ...typed(was ?? {}), of: p.of.map((o) => ({ ...o, ...own(o.key) })) };
  const keys = new Set(p.of.map((o) => o.key));
  return { rows: put(draft.rows?.filter((r) => !joining.has(r.id)), row), out: draft.out?.filter((k) => !keys.has(k)) };
}
/** Break a product up: its parts are loose again, except those another product still takes. Each keeps the markup typed for it. */
export function splitProduct(draft: Edited, now: Rows, id: string): Edited {
  const row = now.rows.find((r) => r.id === id);
  if (!row) return draft;
  const others = new Set(now.rows.filter((r) => r.id !== id).flatMap((r) => r.parts.map((p) => p.key))), on = new Set(now.parts.map((p) => p.key));
  const freed = row.parts.filter((p) => !others.has(p.key) && on.has(p.key)).map((p): DraftRow => ({ id: looseId(p.key), ...typed(p.markupBp === undefined ? row : p), of: [{ key: p.key, name: p.name, units: 1 }] }));
  return { rows: [...(draft.rows ?? []).filter((r) => r.id !== id), ...freed], out: draft.out };
}
/** Quote a part on its own, whatever else takes it: a product the plates made by themselves is kept, or it would come apart. */
export function addLoose(draft: Edited, now: Rows, key: string): Edited {
  const p = now.parts.find((x) => x.key === key);
  const { rows } = now.rows.filter((r) => r.product && r.parts.some((x) => x.key === key)).reduce<Edited>((d, r) => keepRow(d, now, r.id), draft);
  return p ? { rows: put(rows, { id: looseId(key), of: [{ key, name: p.name, units: 1 }] }), out: draft.out?.filter((k) => k !== key) } : draft;
}
/** Take a loose part out of the quote. It is listed as not quoted until it is added again. */
export function dropLoose(draft: Edited, id: string): Edited {
  const key = id.slice(looseId("").length);
  return { rows: draft.rows?.filter((r) => r.id !== id), out: [...(draft.out ?? []).filter((k) => k !== key), key] };
}

/** What a saved quote's rows say, as a draft: every row as saved, and what they leave out of its included plates stays out. */
export function rowsFrom(input: Pick<QuoteInput, "items" | "plates">, plates: readonly PlateSnapshot[]): Edited & Pick<Draft, "full"> {
  const names = new Map(plates.flatMap((p) => (p.parts ?? []).map((x) => [x.key, x.name] as const))), items = input.items ?? [];
  const taken = new Set(items.flatMap((i) => i.of.map((o) => o.key)));
  const out = [...new Set(input.plates.flatMap((p) => (p.include ? (p.parts ?? []).map((x) => x.key) : [])))].filter((k) => !taken.has(k));
  const full = Object.fromEntries(input.plates.flatMap((p) => (p.parts ?? []).flatMap((x) => (x.full === undefined ? [] : [[x.key, x.full] as const]))));
  return {
    ...(Object.keys(full).length ? { full } : {}),
    rows: items.map((i) => ({ id: i.id, ...(i.name ? { name: i.name } : {}), quantity: i.quantity, ...typed(i), of: i.of.map((o) => ({ ...o, name: names.get(o.key) ?? "" })) })),
    ...(out.length ? { out } : {}),
  };
}

/** The draft with every row it shows now, and what it leaves out, written down: they stop following the setting. */
export function settleRows(draft: Pick<Draft, "rows" | "out" | "plates">, plates: readonly PlateSnapshot[], start: QuoteStart): Edited {
  const now = quoteRows(plates.map((p) => ({ index: p.index, include: draft.plates[p.index]?.include ?? true, manual: !!p.manual, parts: plateParts(p, draft.plates[p.index]) })), draft, start);
  const old = draft.rows ?? [], shown = new Set(now.rows.map((r) => r.id)), out = [...new Set([...(draft.out ?? []), ...now.unquoted.map((p) => p.key)])];
  return { rows: [...now.rows.map((r) => old.find((x) => x.id === r.id) ?? kept(r)), ...old.filter((x) => !shown.has(x.id))], ...(out.length ? { out } : {}) };
}

/**
 * New plates took the place of `was`: rows find their parts again by key, else (a resized or edited model) by the name Orca gives
 * them. A product keeps the parts that are gone, to be told; a loose part goes with its part. `deleted`: a plate the host removed,
 * so the later ones, and the parts named after their place, moved down by one.
 */
type Carried = Pick<Draft, "rows" | "out" | "full" | "extras" | "details">;
export function carryRows(draft: Carried, was: readonly Plate[], now: readonly Plate[], deleted?: number): Carried {
  const names = (list: readonly Plate[]): Map<string, string> => new Map(list.flatMap((p) => plateParts(p).map((x) => [x.key, x.name] as const)));
  const old = names(was), fresh = names(now);
  const find = (key: string): string | undefined => {
    const place = OWN.exec(key);
    if (place && deleted !== undefined) { const i = Number(place[1]); return i === deleted ? undefined : ownKey(i > deleted ? i - 1 : i); }
    if (fresh.has(key)) return key;
    const name = old.get(key);
    return name ? [...fresh].find(([k, n]) => !old.has(k) && n === name)?.[0] : undefined;
  };
  const ids = new Map<string, string>(), rows: DraftRow[] = [];
  for (const r of draft.rows ?? []) {
    const of = r.of.map((o) => { const key = find(o.key); return key === undefined ? { ...o, lost: true } : { ...o, key, ...(fresh.get(key) ? { name: fresh.get(key)! } : {}) }; });
    if (!isProduct(r.id) && of[0] && "lost" in of[0]) continue;
    const id = isProduct(r.id) ? r.id : looseId(of[0]?.key ?? "");
    if (rows.some((x) => x.id === id)) continue;
    ids.set(r.id, id);
    rows.push({ ...r, id, of: of.filter((o, k) => of.findIndex((x) => x.key === o.key) === k).map((o) => ({ key: o.key, name: o.name, units: o.units, ...typed(o) })) });
  }
  const out = (draft.out ?? []).flatMap((k) => find(k) ?? []);
  // What the sheet says of a loose part (its photo, a name typed there) goes with it. A part that is gone keeps it, should it come
  // back; one named after its place does not: another plate can take that place.
  const sheet = Object.entries(draft.details?.rows ?? {}).flatMap(([id, r]) => {
    const key = id.startsWith(looseId("")) ? id.slice(looseId("").length) : null, to = key === null ? key : find(key);
    return key === null || (to === undefined && !isOwn(key)) ? [[id, r] as const] : to ? [[looseId(to), r] as const] : [];
  });
  const full = Object.entries(draft.full ?? {}).flatMap(([k, n]) => { const to = find(k); return to === undefined ? [] : [[to, n] as const]; });
  return {
    rows: rows.length ? rows : undefined, out: out.length ? out : undefined, full: full.length ? Object.fromEntries(full) : undefined,
    details: draft.details?.rows ? { ...draft.details, rows: Object.fromEntries(sheet) } : draft.details,
    extras: draft.extras.some((e) => e.item !== undefined && ids.get(e.item) !== undefined && ids.get(e.item) !== e.item) ? draft.extras.map((e) => (e.item === undefined ? e : { ...e, item: ids.get(e.item) ?? e.item })) : draft.extras,
  };
}

/** Per-unit extras meant for a row that is no longer in the quote: nobody pays for them until they get another one. */
export const lostExtras = (extras: readonly QuoteExtra[], rows: readonly { id: string }[]): QuoteExtra[] => extras.filter((e) => e.per === "piece" && e.item !== undefined && !rows.some((r) => r.id === e.item));
