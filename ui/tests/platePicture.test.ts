// The picture of a plate's pieces: drawn on the page from the triangles the host sends, at the right of the plate's card.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { App } from "vue";

vi.mock("../src/bridge", async (orig) => ({ ...(await orig<typeof import("../src/bridge")>()), call: vi.fn() }));
import { BridgeError, call } from "../src/bridge";
import PlateList from "../src/components/plates/PlateList.vue";
import { sampleShape } from "../src/mock/shapes";
import { drawShape, PICTURE, plateImage, type PlateShape } from "../src/plateShape";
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
const cubes = (...items: number[][]): PlateShape => ({ meshes: [CUBE], items: items.map((a) => ({ mesh: 0, at: a })) });
type Dot = [number, number, number, number];
const dots = (px: Uint8ClampedArray): Dot[] => Array.from({ length: px.length / 4 }, (_, i) => Array.from(px.subarray(4 * i, 4 * i + 4)) as Dot);
const solid = (px: Uint8ClampedArray): Dot[] => dots(px).filter((d) => d[3] === 255);

describe("drawShape", () => {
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
    const front = { mesh: 0, at: at(0, -20) }, back = { mesh: 0, at: at(-3, 0, 0) };
    const one = drawShape({ meshes: [CUBE], items: [front, back] }, "#888888")!, other = drawShape({ meshes: [CUBE], items: [back, front] }, "#888888")!;
    expect(other).toEqual(one);
  });
  test("a mirrored piece is lit like the piece it mirrors, though its triangles go the other way round", () => {
    expect(drawShape(cubes(at(0, 0, 0, -1)), "#888888")).toEqual(drawShape(cubes(at()), "#888888"));
  });
  test("the plate fills the picture whatever its size", () => {
    const wide = (s: PlateShape): number => { const xs = dots(drawShape(s, null)!).flatMap((d, i) => (d[3] ? [i % PICTURE] : [])); return Math.max(...xs) - Math.min(...xs); };
    for (const s of [cubes(at()), cubes(at(), at(200), at(0, 150)), sampleShape("lamp")!]) expect(wide(s)).toBeGreaterThan(PICTURE * 0.85);
  });
  test("nothing to draw, or numbers that are none, give no picture", () => {
    expect(drawShape({ meshes: [], items: [] }, null)).toBeNull();
    expect(drawShape(cubes([NaN, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, Infinity]), null)).toBeNull();
  });
});

test("a picture is asked for once per shape and colour; one that failed is asked for again", async () => {
  vi.mocked(call).mockReset().mockResolvedValue(cubes(at()) as never);
  const first = await plateImage("once", "#111111");
  expect(await plateImage("once", "#111111")).toBe(first);
  expect(call).toHaveBeenCalledTimes(1);
  vi.mocked(call).mockRejectedValueOnce(new BridgeError("timeout"));
  expect(await plateImage("later", null)).toBeNull();
  expect(await plateImage("later", null)).not.toBeNull();
});

describe("on the plate's card", () => {
  let app: App | null = null, root: HTMLElement;
  const paint = vi.fn();
  beforeEach(() => {
    en(); load("products"); paint.mockReset();
    vi.stubGlobal("ImageData", class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ putImageData: paint })) as never);
    vi.mocked(call).mockReset().mockImplementation(((_: string, a: { id: string }) => { const s = sampleShape(a.id); return s ? Promise.resolve(s) : Promise.reject(new BridgeError("missing")); }) as never);
  });
  afterEach(() => { app?.unmount(); root.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const cards = () => [...root.querySelectorAll<HTMLElement>("article")];
  const picture = (card: HTMLElement) => card.querySelector<HTMLElement>("[data-testid=plate-picture]");
  const show = async (): Promise<void> => { ({ app, root } = mount(PlateList)); await settle(); };

  test("every sliced plate has its picture, which a screen reader skips", async () => {
    await show();
    expect(vi.mocked(call).mock.calls).toEqual([["plate_shape", { id: "sides" }], ["plate_shape", { id: "bases" }], ["plate_shape", { id: "lamp" }]]);
    expect(paint).toHaveBeenCalledTimes(3);
    for (const c of cards()) expect(picture(c)!.getAttribute("aria-hidden")).toBe("true");
    expect(cards().every((c) => c.classList.contains("pictured"))).toBe(true);
    setPlateControl(0, { include: false }); // the picture stays, dimmed
    await settle();
    expect(picture(cards()[0]!)).not.toBeNull();
  });
  test("a plate sliced again is drawn again", async () => {
    await show();
    store.plates = store.plates.map((p, i) => (i ? p : { ...p, shape: "clip" }));
    await settle();
    expect(vi.mocked(call).mock.lastCall).toEqual(["plate_shape", { id: "clip" }]);
    expect(paint).toHaveBeenCalledTimes(4);
  });
  test("without a shape, or when the host has it no more, the card is the one it was", async () => {
    store.plates = store.plates.map((p, i) => (i === 0 ? { ...p, shape: null } : i === 1 ? { ...p, shape: "gone" } : p));
    await show();
    expect(cards().map((c) => !!picture(c))).toEqual([false, false, true]);
    expect(cards()[0]!.classList.contains("pictured") || cards()[1]!.classList.contains("pictured")).toBe(false);
    expect(cards()[1]!.textContent).toContain("Base");
  });
  test("the colour is the filament the plate uses most of", async () => {
    const other = store.plates[0]!.slots[0]!;
    store.plates = [{ ...store.plates[0]!, shape: "vase", slots: [{ ...other, grams: 5, color: "#00FF00" }, { ...other, n: 2, grams: 90, color: "#D62828" }] }];
    await show();
    const px = (paint.mock.calls[0]![0] as { data: Uint8ClampedArray }).data;
    expect(solid(px).every(([r, g]) => r > g)).toBe(true);
  });
});
