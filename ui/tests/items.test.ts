// The rows of a quote (state/items.ts): what enters by itself after slicing, what the user builds, and what survives a new slice.
import { describe, expect, test } from "vitest";
import { keepPhotos, withPhoto } from "../src/state/sheet";
import { addLoose, carryRows, dropLoose, editRow, keepRow, lostExtras, putProduct, quoteRows, settleRows, splitProduct, type RowPlate, type Rows } from "../src/state/items";
import type { Draft, PlateSnapshot, QuoteExtra } from "../src/state/types";

const part = (key: string, pieces: number, name = key.toUpperCase()) => ({ key, name, pieces, volume: 1000 });
const plate = (index: number, ...parts: ReturnType<typeof part>[]): RowPlate => ({ index, include: true, manual: false, parts });
/** One part alone, a plate that mixes two, one nobody could count and a manual entry. */
const PLATES = [plate(0, part("a", 12)), plate(1, part("b", 4), part("c", 10)), plate(2, part("plate:2", 1, "")), { ...plate(3, part("own1", 6, "Vase")), manual: true }];
const snap = (p: RowPlate): PlateSnapshot => ({ index: p.index, parts: p.parts.map((x) => ({ ...x })), name: null, seconds: 0, slots: [], manual: p.manual }) as unknown as PlateSnapshot;
type D = Pick<Draft, "rows" | "out">;
const none: D = {};
const show = (r: Rows) => r.rows.map((x) => [x.id, x.quantity, x.parts.map((p) => `${p.units} ${p.key}`).join(" + ")]);
const left = (r: Rows) => r.unquoted.map((p) => p.key);

describe("after slicing", () => {
  test("a plate with several parts is one product; one part alone, uncounted or typed by hand is a loose part with its pieces", () => {
    const r = quoteRows(PLATES, none, "product");
    expect(show(r)).toEqual([["part:a", 12, "1 a"], ["prod:b", 1, "4 b + 10 c"], ["part:plate:2", 1, "1 plate:2"], ["part:own1", 6, "1 own1"]]);
    expect(left(r)).toEqual([]);
  });
  test("every part on its own", () => {
    expect(show(quoteRows(PLATES, none, "parts"))).toEqual([["part:a", 12, "1 a"], ["part:b", 4, "1 b"], ["part:c", 10, "1 c"], ["part:plate:2", 1, "1 plate:2"], ["part:own1", 6, "1 own1"]]);
  });
  test("nothing until chosen, except what was typed by hand", () => {
    const r = quoteRows(PLATES, none, "empty");
    expect(show(r)).toEqual([["part:own1", 6, "1 own1"]]);
    expect(left(r)).toEqual(["a", "b", "c", "plate:2"]);
  });
  test("a part on several plates is one row with all its pieces, and a plate left out brings none", () => {
    const two = [plate(0, part("a", 12)), plate(1, part("a", 5)), { ...plate(2, part("a", 90)), include: false }];
    expect(show(quoteRows(two, none, "product"))).toEqual([["part:a", 17, "1 a"]]);
    expect(quoteRows(two, none, "product").parts).toEqual([{ key: "a", name: "A", pieces: 17, plates: [0, 1] }]);
  });
});

describe("what the user does", () => {
  const at = (d: D, start: "product" | "parts" | "empty" = "product") => quoteRows(PLATES, d, start);
  test("editing a row keeps it; the rest still follow the setting", () => {
    const d = editRow(none, at(none), "prod:b", { quantity: 5, name: " Lamp " });
    expect(d.rows).toEqual([{ id: "prod:b", name: "Lamp", quantity: 5, of: [{ key: "b", name: "B", units: 4 }, { key: "c", name: "C", units: 10 }] }]);
    expect(show(at(d, "parts"))).toEqual([["part:a", 12, "1 a"], ["prod:b", 5, "4 b + 10 c"], ["part:plate:2", 1, "1 plate:2"], ["part:own1", 6, "1 own1"]]);
    expect(at(editRow(d, at(d), "prod:b", { name: "" })).rows[1]).toMatchObject({ name: "", quantity: 5 });
  });
  test("a row kept as it is changes nothing on screen", () => {
    expect(show(at(keepRow(none, at(none), "part:a")))).toEqual(show(at(none)));
  });
  test("a product takes its parts out of the loose ones, from any plate; what it leaves of an automatic product is loose", () => {
    const d = putProduct(none, at(none), { id: "prod:x", name: "Organizer", quantity: 10, of: [{ key: "a", name: "A", units: 2 }, { key: "b", name: "B", units: 1 }] });
    expect(show(at(d))).toEqual([["prod:x", 10, "2 a + 1 b"], ["part:c", 10, "1 c"], ["part:plate:2", 1, "1 plate:2"], ["part:own1", 6, "1 own1"]]);
  });
  test("a part can be in a product and be sold loose as well, and stays so when the product is edited", () => {
    let d = putProduct(none, at(none), { id: "prod:x", name: "", quantity: 1, of: [{ key: "a", name: "A", units: 2 }] });
    d = addLoose(d, at(d), "a");
    expect(show(at(d)).slice(0, 2)).toEqual([["prod:x", 1, "2 a"], ["part:a", 12, "1 a"]]);
    d = putProduct(d, at(d), { id: "prod:x", name: "", quantity: 1, of: [{ key: "a", name: "A", units: 3 }] });
    expect(show(at(d)).slice(0, 2)).toEqual([["prod:x", 1, "3 a"], ["part:a", 12, "1 a"]]);
  });
  test("breaking a product up frees its parts, except those another product takes", () => {
    let d = putProduct(none, at(none), { id: "prod:x", name: "", quantity: 1, of: [{ key: "a", name: "A", units: 2 }, { key: "b", name: "B", units: 1 }] });
    d = putProduct(d, at(d), { id: "prod:y", name: "", quantity: 1, of: [{ key: "b", name: "B", units: 1 }] });
    d = splitProduct(d, at(d), "prod:x");
    expect(show(at(d)).slice(0, 2)).toEqual([["part:a", 12, "1 a"], ["prod:y", 1, "1 b"]]);
    const auto = splitProduct(none, at(none), "prod:b"); // one made by itself does not come back
    expect(show(at(auto))).toEqual(show(at(none, "parts")));
  });
  test("a loose part taken out is listed as not quoted until it is added", () => {
    const d = dropLoose(none, "part:a");
    expect([show(at(d)).length, left(at(d))]).toEqual([3, ["a"]]);
    expect(show(at(addLoose(d, at(d), "a")))).toEqual(show(at(none)));
  });
  test("a product whose plate is left out says which part is missing", () => {
    const d = putProduct(none, at(none), { id: "prod:x", name: "", quantity: 1, of: [{ key: "a", name: "A", units: 2 }, { key: "b", name: "B", units: 1 }] });
    const out = quoteRows(PLATES.map((p) => (p.index === 0 ? { ...p, include: false } : p)), d, "product");
    expect(out.rows.find((r) => r.id === "prod:x")!.parts.map((p) => [p.name, p.missing])).toEqual([["A", true], ["B", false]]);
  });
});

describe("a new slice", () => {
  const extra: QuoteExtra = { key: "x", label: "Screw", unitMinor: 10, qtyE3: 1000, per: "piece", item: "part:a" };
  const draft = (d: D) => ({ extras: [extra], ...d });
  test("rows find their parts by key; else, a resized model by its name, and extras follow", () => {
    const d = draft({ rows: [{ id: "part:a", quantity: 50, of: [{ key: "a", name: "A", units: 1 }] }, { id: "prod:x", of: [{ key: "a", name: "A", units: 2 }, { key: "b", name: "B", units: 1 }] }], out: ["c"] });
    const now = [plate(0, part("a2", 9, "A")), plate(1, part("b", 4), part("c", 10))].map(snap);
    const next = carryRows(d, PLATES.map(snap), now);
    expect(next.rows).toEqual([{ id: "part:a2", quantity: 50, of: [{ key: "a2", name: "A", units: 1 }] }, { id: "prod:x", of: [{ key: "a2", name: "A", units: 2 }, { key: "b", name: "B", units: 1 }] }]);
    expect(next.out).toEqual(["c"]);
    expect(next.extras[0]!.item).toBe("part:a2");
  });
  test("a part that is gone leaves the loose rows, and stays in its product to be told", () => {
    const d = draft({ rows: [{ id: "part:a", quantity: 50, of: [{ key: "a", name: "A", units: 1 }] }, { id: "prod:x", of: [{ key: "a", name: "A", units: 2 }, { key: "b", name: "B", units: 1 }] }] });
    const next = carryRows(d, PLATES.map(snap), [snap(plate(0, part("b", 4)))]);
    expect(next.rows!.map((r) => [r.id, r.of.map((o) => o.key)])).toEqual([["prod:x", ["a", "b"]]]);
    expect(lostExtras(next.extras, next.rows!)).toEqual([extra]);
  });
  test("an uncounted plate is known by its place: the ones after a deleted plate move with it", () => {
    const own = (i: number) => plate(i, part(`plate:${i}`, 1, ""));
    const d = draft({ rows: [0, 1, 2].map((i) => ({ id: `part:plate:${i}`, quantity: i + 5, of: [{ key: `plate:${i}`, name: "", units: 1 }] })) });
    const next = carryRows(d, [0, 1, 2].map((i) => snap(own(i))), [0, 1].map((i) => snap(own(i))), 1);
    expect(next.rows!.map((r) => [r.id, r.quantity])).toEqual([["part:plate:0", 5], ["part:plate:1", 7]]);
  });
  test("settling writes every row down, so a later change of the setting moves nothing", () => {
    const d = { ...settleRows({ plates: {} }, PLATES.map(snap), "product") };
    for (const start of ["parts", "empty"] as const) expect(show(quoteRows(PLATES, d, start))).toEqual(show(quoteRows(PLATES, none, "product")));
    const nothing = settleRows({ plates: {} }, PLATES.map(snap), "empty");
    expect(left(quoteRows(PLATES, nothing, "product"))).toEqual(["a", "b", "c", "plate:2"]);
  });
});

describe("the photo of a row", () => {
  const P = "p-aaaaaaaa", Q = "p-bbbbbbbb";
  test("goes on one row and off again, and leaves the rest of the sheet's edits alone", () => {
    const one = withPhoto({ templateId: "modern", rows: { "part:a": { label: "Hook" } } }, "part:a", P);
    expect(one).toEqual({ templateId: "modern", rows: { "part:a": { label: "Hook", photo: P } } });
    expect(withPhoto(one, "part:a")).toEqual({ templateId: "modern", rows: { "part:a": { label: "Hook" } } });
    expect(withPhoto(withPhoto(undefined, "prod:x", P), "prod:x")).toBeUndefined();
  });
  test("follows a loose part whose model changed, stays for one that is gone, and is not taken by another plate's own part", () => {
    const d = { rows: undefined, out: undefined, extras: [], details: { rows: { "part:a": { photo: P }, "part:b": { photo: Q }, "prod:x": { photo: P } } } };
    const next = carryRows(d, [snap(plate(0, part("a", 1))), snap(plate(1, part("b", 1)))], [snap(plate(0, { ...part("a", 1), key: "a2" }))]);
    expect(next.details).toEqual({ rows: { "part:a2": { photo: P }, "part:b": { photo: Q }, "prod:x": { photo: P } } });
    const own = { rows: undefined, out: undefined, extras: [], details: { rows: { "part:plate:0": { photo: P }, "part:plate:1": { photo: Q } } } };
    const uncounted = (index: number) => ({ ...snap(plate(index, part("z", 1))), parts: undefined });
    expect(carryRows(own, [uncounted(0), uncounted(1)], [uncounted(0)], 0).details).toEqual({ rows: { "part:plate:0": { photo: Q } } });
  });
  test("one changed in the calculator is not lost when the preview saves its own edits", () => {
    const was = { rows: { "part:a": { photo: P } } }, saved = { rows: { "part:a": { photo: P, label: "Hook" } } };
    expect(keepPhotos(was, was, saved)).toBe(saved);
    expect(keepPhotos(was, withPhoto(was, "part:a", Q), saved)).toEqual({ rows: { "part:a": { photo: Q, label: "Hook" } } });
    expect(keepPhotos(was, withPhoto(was, "part:a"), saved)).toEqual({ rows: { "part:a": { label: "Hook" } } });
  });
});
