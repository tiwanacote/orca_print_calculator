// The picture of a plate's pieces: drawn on the page from the triangles the host sends, at the right of the plate's card.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { App } from "vue";

vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: vi.fn() }));
import { BridgeError, call } from "../src/bridge";
import PlateList from "../src/components/plates/PlateList.vue";
import { painted, stubCanvas } from "./canvas";
import { sampleShape } from "../src/mock/shapes";
import { draw, PICTURE, plateImage, type PlateShape, sideBySide, solidsOf } from "../src/plateShape";
import { setPlateControl, store } from "../src/state/store";
import { en, load, mount } from "./priceKit";
import { settle } from "./pv";

const b64 = (a: Float32Array | Uint32Array): string => btoa(String.fromCharCode(...new Uint8Array(a.buffer)));
const at = (x = 0, y = 0, z = 0, sx = 1): number[] => [sx, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
/** A 10 mm cube around x = y = 0, on the plate. */
const CUBE = {
  v: b64(Float32Array.from([0, 10].flatMap((z) => [-5, -5, z, 5, -5, z, 5, 5, z, -5, 5, z]))),
  t: b64(Uint32Array.from([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7])),
};
const cubes = (...items: number[][]): PlateShape => ({ meshes: [CUBE], items: items.map((a, piece) => ({ mesh: 0, at: a, piece, part: "cube" })) });
const drawShape = (shape: PlateShape, color: string | null) => draw(solidsOf(shape).map((s) => ({ ...s, color })), PICTURE);
type Dot = [number, number, number, number];
const dots = (px: Uint8ClampedArray): Dot[] => Array.from({ length: px.length / 4 }, (_, i) => Array.from(px.subarray(4 * i, 4 * i + 4)) as Dot);
const solid = (px: Uint8ClampedArray): Dot[] => dots(px).filter((d) => d[3] === 255);

describe("the drawing", () => {
  test("a piece stands on a see-through floor, with nothing in the corners", () => {
    const px = drawShape(cubes(at()), "#2E6FBF")!, all = dots(px);
    expect(all).toHaveLength(PICTURE * PICTURE);
    for (const i of [0, PICTURE - 1, all.length - PICTURE, all.length - 1]) expect(all[i]![3]).toBe(0);
    expect(all[(PICTURE / 2) * PICTURE + PICTURE / 2]![3]).toBe(255);
    expect(all.some((d) => d[3] > 60 && d[3] < 120)).toBe(true); // the floor, on any page colour
  });
  test("the three sides that show are lit differently, in the filament's colour, black included", () => {
    const shades = (color: string | null): number[] => {
      const seen = new Map<string, number>();
      for (const [r, g, b] of solid(drawShape(cubes(at()), color)!)) seen.set(`${r},${g},${b}`, (seen.get(`${r},${g},${b}`) ?? 0) + 1);
      return [...seen].filter(([, n]) => n > 500).map(([k]) => Number(k.split(",")[0]));
    };
    for (const color of ["#D62828", "#000000", "#FFFFFF", null]) expect(new Set(shades(color)).size, String(color)).toBe(3);
    expect(solid(drawShape(cubes(at()), "#D62828")!).every(([r, g]) => r > g)).toBe(true);
  });
  test("what is in front hides what is behind, in whatever order they come", () => {
    const front = at(0, -20), back = at(-3, 0, 0);
    expect(drawShape(cubes(back, front), "#888888")).toEqual(drawShape(cubes(front, back), "#888888"));
  });
  test("a mirrored piece is lit like the piece it mirrors, though its triangles go the other way round", () => {
    expect(drawShape(cubes(at(0, 0, 0, -1)), "#888888")).toEqual(drawShape(cubes(at()), "#888888"));
  });
  test("the plate fills the picture whatever its size", () => {
    const wide = (s: PlateShape): number => { const xs = dots(drawShape(s, null)!).flatMap((d, i) => (d[3] ? [i % PICTURE] : [])); return Math.max(...xs) - Math.min(...xs); };
    for (const s of [cubes(at()), cubes(at(), at(200), at(0, 150)), sampleShape("lamp")!]) expect(wide(s)).toBeGreaterThan(PICTURE * 0.85);
  });
  test("pieces put side by side stand on the floor and do not touch, whatever plate or height they come from", () => {
    const solids = solidsOf(cubes(at(300, 300, 7), at(0, 0, 0, 3), at(-80), at(0), at(0)));
    const placed = sideBySide([[solids[0]!, solids[1]!], ...solids.slice(2).map((x) => [x])]).map((piece) => piece.flatMap((x) => Array.from({ length: x.p.length / 3 }, (_, i) => Array.from(x.p.subarray(3 * i, 3 * i + 3)))));
    const span = (points: number[][], r: number): [number, number] => [Math.min(...points.map((q) => q[r]!)), Math.max(...points.map((q) => q[r]!))];
    for (const [k, a] of placed.entries()) {
      expect(span(a, 2)[0]).toBe(0);
      for (const b of placed.slice(k + 1)) expect([0, 1].some((r) => span(a, r)[0] > span(b, r)[1] || span(b, r)[0] > span(a, r)[1])).toBe(true);
    }
    expect(span(placed[0]!, 0)[1] - span(placed[0]!, 0)[0]).toBeCloseTo(320, 3); // the solids of one piece keep their places
  });
  test("nothing to draw, or numbers that are none, give no picture", () => {
    expect(drawShape({ meshes: [], items: [] }, null)).toBeNull();
    expect(drawShape(cubes([NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, Infinity]), null)).toBeNull();
  });
});

beforeEach(stubCanvas);
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test("a picture is asked for once per shape and colour; one that failed is asked for again", async () => {
  vi.mocked(call).mockReset().mockResolvedValue(cubes(at()) as never);
  const first = await plateImage("once", "#111111");
  expect(first).toMatch(/^data:image\/png/);
  expect(await plateImage("once", "#111111")).toBe(first);
  expect(await plateImage("once", "#222222")).not.toBe(first); // the same pieces: only drawn again
  expect(call).toHaveBeenCalledTimes(1);
  vi.mocked(call).mockRejectedValueOnce(new BridgeError("timeout"));
  expect(await plateImage("later", null)).toBe("");
  expect(await plateImage("later", null)).not.toBe("");
});

describe("on the plate's card", () => {
  let app: App | null = null, root: HTMLElement, n = 0;
  beforeEach(() => {
    en(); load("products");
    n += 1; // pictures are remembered by id: each test asks for its own
    store.plates = store.plates.map((p) => ({ ...p, shape: `${p.shape}#${n}` }));
    vi.mocked(call).mockReset().mockImplementation(((_: string, a: { id: string }) => { const s = sampleShape(a.id.split("#")[0]!); return s ? Promise.resolve(s) : Promise.reject(new BridgeError("missing")); }) as never);
  });
  afterEach(() => { app?.unmount(); root.remove(); });
  const cards = () => [...root.querySelectorAll<HTMLElement>("article")];
  const picture = (card: HTMLElement) => card.querySelector<HTMLElement>("[data-testid=plate-picture]");
  const show = async (): Promise<void> => { ({ app, root } = mount(PlateList)); await vi.waitFor(() => expect(root.querySelectorAll(".pictured").length).toBe(root.querySelectorAll(".pictured img").length)); };

  test("every sliced plate has its picture, which a screen reader skips", async () => {
    await show();
    expect(vi.mocked(call).mock.calls.map(([, a]) => (a as { id: string }).id)).toEqual(["sides", "bases", "lamp"].map((x) => `${x}#${n}`));
    expect(cards().map((c) => picture(c)?.getAttribute("aria-hidden"))).toEqual(["true", "true", "true"]);
    setPlateControl(0, { include: false }); // the picture stays, dimmed
    await settle();
    expect(picture(cards()[0]!)).not.toBeNull();
  });
  test("a plate sliced again is drawn again", async () => {
    await show();
    const src = () => picture(cards()[0]!)!.querySelector("img")!.src, was = src();
    store.plates = store.plates.map((p, i) => (i ? p : { ...p, shape: `clip#${n}` }));
    await vi.waitFor(() => expect(src()).not.toBe(was));
  });
  test("without a shape, or when the host has it no more, the card is the one it was", async () => {
    store.plates = store.plates.map((p, i) => (i === 0 ? { ...p, shape: null } : i === 1 ? { ...p, shape: "gone" } : p));
    await show();
    expect(cards().map((c) => !!picture(c))).toEqual([false, false, true]);
    expect(cards().map((c) => c.classList.contains("pictured"))).toEqual([false, false, true]);
    expect(cards()[1]!.textContent).toContain("Base");
  });
  test("the colour is the filament the plate uses most of", async () => {
    const other = store.plates[0]!.slots[0]!;
    store.plates = [{ ...store.plates[0]!, slots: [{ ...other, grams: 5, color: "#00FF00" }, { ...other, n: 2, grams: 90, color: "#D62828" }] }];
    await show();
    expect(solid(painted[painted.length - 1]!).every(([r, g]) => r > g)).toBe(true);
  });
});
