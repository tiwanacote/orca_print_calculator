// Dev harness: simple pieces for the pictures of the sample plates, in the form the host sends them (plate_shape).
import type { PlateShape } from "../plateShape";

type Mesh = { v: number[]; t: number[] };
type Placed = { mesh: number; at: number[] };
const b64 = (a: Float32Array | Uint32Array): string => btoa(Array.from(new Uint8Array(a.buffer), (c) => String.fromCharCode(c)).join(""));

/** A turned solid: [radius, height] from the bottom up. Few sides make a prism: 4 is a box. */
const lathe = (rings: readonly (readonly [number, number])[], sides = 48, stretch = 1): Mesh => {
  const v: number[] = [], t: number[] = [];
  for (const [r, z] of [[0, rings[0]![1]] as const, ...rings, [0, rings[rings.length - 1]![1]] as const]) {
    for (let s = 0; s < sides; s++) { const a = ((s + 0.5) / sides) * 2 * Math.PI; v.push(r * Math.cos(a) * stretch, r * Math.sin(a), z); }
  }
  for (let k = 0; k <= rings.length; k++) for (let s = 0; s < sides; s++) {
    const a = k * sides + s, b = k * sides + ((s + 1) % sides);
    t.push(a, b, b + sides, a, b + sides, a + sides);
  }
  return { v, t };
};
const box = (w: number, d: number, h: number): Mesh => lathe([[d / Math.SQRT2, 0], [d / Math.SQRT2, h]], 4, w / d);
/** Solids put together into one piece, each moved by [x, y, z]. */
const join = (...of: readonly (readonly [Mesh, number, number, number])[]): Mesh => {
  const v: number[] = [], t: number[] = [];
  for (const [mesh, ...by] of of) { const from = v.length / 3; v.push(...mesh.v.map((n, k) => n + by[k % 3]!)); t.push(...mesh.t.map((n) => n + from)); }
  return { v, t };
};
const tray = join([box(110, 80, 3), 0, 0, 0], [box(110, 4, 14), 0, 38, 3], [box(110, 4, 14), 0, -38, 3], [box(4, 72, 14), 53, 0, 3], [box(4, 72, 14), -53, 0, 3]);
const hook = join([box(5, 30, 6), 0, 0, 0], [box(16, 5, 6), 5.5, 17.5, 0], [box(5, 12, 6), 11, 9, 0], [box(16, 5, 6), -5.5, -17.5, 0], [box(5, 12, 6), -11, -9, 0]);

/** Rows of `n` copies, `gap` mm apart. */
const grid = (mesh: number, n: number, across: number, gap: readonly [number, number], from: readonly [number, number] = [0, 0]): Placed[] =>
  Array.from({ length: n }, (_, i) => ({ mesh, at: [1, 0, 0, from[0] + (i % across) * gap[0], 0, 1, 0, from[1] + Math.floor(i / across) * gap[1], 0, 0, 1, 0] }));

const vase = lathe([[16, 0], [22, 12], [24, 26], [18, 44], [12, 56], [15, 64]]), clip = lathe([[6, 0], [6, 3], [3, 3], [3, 9], [4.5, 11]], 24);
/** `parts`: the key each mesh has in mock/fixtures.ts countedPlates. */
const SAMPLES: Record<string, { meshes: Mesh[]; parts: string[]; items: Placed[] }> = {
  sku: { meshes: [box(30, 30, 18)], parts: ["5b1f0c2a9d3e"], items: grid(0, 12, 4, [42, 42]) },
  clip: { meshes: [clip], parts: ["a07c44e1b6f2"], items: grid(0, 30, 6, [18, 18]) },
  mixed: { meshes: [box(34, 34, 22), clip], parts: ["c93e5d7f1a48", "a07c44e1b6f2"], items: [...grid(0, 4, 2, [48, 48]), ...grid(1, 10, 5, [18, 18], [-12, 88])] },
  sides: { meshes: [box(8, 70, 60)], parts: ["51de00000001"], items: grid(0, 12, 6, [22, 90]) },
  bases: { meshes: [box(70, 50, 6)], parts: ["ba5e00000001"], items: grid(0, 6, 2, [84, 64]) },
  lamp: {
    meshes: [lathe([[34, 0], [34, 5], [30, 8], [6, 10], [6, 16]]), box(96, 12, 8), lathe([[36, 0], [35, 6], [18, 46], [14, 52]]), lathe([[8, 0], [8, 7]], 6)],
    parts: ["1a0000000001", "1a0000000002", "1a0000000003", "1a0000000004"],
    items: [...grid(0, 1, 1, [0, 0]), ...grid(1, 2, 1, [0, 20], [36, 62]), ...grid(2, 1, 1, [0, 0], [82, 0]), ...grid(3, 4, 4, [24, 0], [-2, -52])],
  },
  trays: { meshes: [tray], parts: ["72a400000001"], items: grid(0, 2, 1, [0, 92]) },
  hooks: { meshes: [hook], parts: ["400c00000001"], items: grid(0, 20, 5, [36, 48]) },
  vase: { meshes: [vase], parts: ["vase"], items: grid(0, 2, 2, [58, 0]) },
};
export const sampleShape = (id: string): PlateShape | null => {
  const s = SAMPLES[id];
  return s ? { meshes: s.meshes.map((m) => ({ v: b64(Float32Array.from(m.v)), t: b64(Uint32Array.from(m.t)) })), items: s.items.map((x, piece) => ({ ...x, piece, part: s.parts[x.mesh]! })) } : null;
};
