// The picture of a plate: its pieces in perspective, drawn here from the triangles the host read when the plate was sliced
// (OrcaSlicer gives a plugin no picture of its own).
import { call } from "./bridge";

/** `v`: points (x, y, z in mm, float32); `t`: triangles (three point numbers, uint32), both little-endian in base64. `items`: each
 *  piece's solids: a mesh and the 3x4 matrix, row by row, that puts it on the plate. */
export type PlateShape = { meshes: { v: string; t: string }[]; items: { mesh: number; at: number[] }[] };

/** Pixels per side: twice the size on the card, for sharp screens. */
export const PICTURE = 208;
const KEEP = 40; // pictures remembered; a drawn one takes 170 kB
const FINE = 2; // drawn this much bigger, then averaged: smooth edges
const PLAIN = "#9A9AA2"; // a filament with no colour
type Vec = [number, number, number];

const bytes = (b64: string): ArrayBuffer => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// OrcaSlicer's own view: from the front, a little to the right, looking down.
const TURN = (-60 * Math.PI) / 180, TILT = (32 * Math.PI) / 180;
const AHEAD: Vec = [-Math.cos(TILT) * Math.cos(TURN), -Math.cos(TILT) * Math.sin(TURN), -Math.sin(TILT)];
const RIGHT: Vec = [-Math.sin(TURN), Math.cos(TURN), 0], UP = cross(RIGHT, AHEAD);
const LIGHT: Vec = [-0.35, -0.55, 0.76];

/** RGBA pixels, PICTURE x PICTURE, or null when there is nothing to draw. */
export function drawShape(shape: PlateShape, color: string | null): Uint8ClampedArray<ArrayBuffer> | null {
  const meshes = shape.meshes.map((m) => ({ v: new Float32Array(bytes(m.v)), t: new Uint32Array(bytes(m.t)) }));
  const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
  const solids = shape.items.flatMap(({ mesh, at }) => {
    const m = meshes[mesh];
    if (!m) return [];
    const p = new Float32Array(m.v.length);
    for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) {
      const x = at[4 * r]! * m.v[i]! + at[4 * r + 1]! * m.v[i + 1]! + at[4 * r + 2]! * m.v[i + 2]! + at[4 * r + 3]!;
      p[i + r] = x;
      if (x < lo[r]!) lo[r] = x;
      if (x > hi[r]!) hi[r] = x;
    }
    return [{ p, t: m.t }];
  });
  if (!lo.every(Number.isFinite) || !hi.every(Number.isFinite)) return null;

  // the floor: the piece of the plate the pieces stand on, with some room around
  const room = Math.max(hi[0] - lo[0], hi[1] - lo[1], 1) * 0.12, middle = lo.map((x, i) => (x + hi[i]!) / 2) as Vec;
  const far = 1.7 * Math.hypot(hi[0] - lo[0] + 2 * room, hi[1] - lo[1] + 2 * room, hi[2] - lo[2]);
  /** Where a point falls (right, up) and how near it is (1 / distance). */
  const see = (x: number, y: number, z: number): Vec => {
    const d: Vec = [x - middle[0], y - middle[1], z - middle[2]], near = 1 / (far + dot(d, AHEAD));
    return [dot(d, RIGHT) * near, dot(d, UP) * near, near];
  };
  const ring = (m: number, z: number): Vec[] => ([[lo[0] - m, lo[1] - m], [hi[0] + m, lo[1] - m], [hi[0] + m, hi[1] + m], [lo[0] - m, hi[1] + m]] as const).map(([x, y]) => see(x, y, z));
  const floor = ring(room, lo[2]), ends = [...floor, ...ring(0, hi[2])];
  const [left, right, low, high] = [0, 1].flatMap((i) => [Math.min(...ends.map((q) => q[i]!)), Math.max(...ends.map((q) => q[i]!))]) as [number, number, number, number];
  const side = PICTURE * FINE, zoom = (side * 0.96) / Math.max(right - left, high - low);
  const place = (q: Vec): Vec => [side / 2 + zoom * (q[0] - (left + right) / 2), side / 2 - zoom * (q[1] - (low + high) / 2), q[2]];

  const nearest = new Float32Array(side * side), px = new Uint8ClampedArray(side * side * 4);
  const fill = (a: Vec, b: Vec, c: Vec, rgba: readonly number[], depth: boolean): void => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) return;
    const x1 = Math.min(side - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)), y1 = Math.min(side - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)); y <= y1; y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)); x <= x1; x++) {
      const u = ((b[0] - x - 0.5) * (c[1] - y - 0.5) - (b[1] - y - 0.5) * (c[0] - x - 0.5)) / area;
      const w = ((c[0] - x - 0.5) * (a[1] - y - 0.5) - (c[1] - y - 0.5) * (a[0] - x - 0.5)) / area;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const i = y * side + x, near = u * a[2] + w * b[2] + (1 - u - w) * c[2];
      if (depth) {
        if (near <= nearest[i]!) continue;
        nearest[i] = near;
      }
      px.set(rgba, i * 4);
    }
  };
  const [f0, f1, f2, f3] = floor.map(place) as [Vec, Vec, Vec, Vec], grey = [128, 128, 136, 95]; // see-through: right on a light and on a dark page
  fill(f0, f1, f2, grey, false);
  fill(f0, f2, f3, grey, false);

  const rgb = [1, 3, 5].map((i) => parseInt((color ?? PLAIN).slice(i, i + 2), 16) || 0);
  for (const { p, t } of solids) {
    const seen: Vec[] = [];
    for (let i = 0; i < p.length; i += 3) seen.push(place(see(p[i]!, p[i + 1]!, p[i + 2]!)));
    const corner = (i: number): Vec => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
    for (let i = 0; i + 2 < t.length; i += 3) {
      const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!];
      if (!seen[a] || !seen[b] || !seen[c]) continue;
      const at = corner(a), to = (q: Vec): Vec => [q[0] - at[0], q[1] - at[1], q[2] - at[2]], normal = cross(to(corner(b)), to(corner(c)));
      // the side that shows is the one that faces the eye, whichever way round a mirrored piece's triangles go
      const eye: Vec = [middle[0] - far * AHEAD[0] - at[0], middle[1] - far * AHEAD[1] - at[1], middle[2] - far * AHEAD[2] - at[2]];
      const lit = Math.max(0, (dot(normal, LIGHT) / (Math.hypot(...normal) || 1)) * (dot(normal, eye) < 0 ? -1 : 1));
      // a sheen on top of the colour, so a black piece shows its shape too
      fill(seen[a], seen[b], seen[c], [...rgb.map((x) => x * (0.3 + 0.55 * lit) + 64 * lit), 255], true);
    }
  }

  const out = new Uint8ClampedArray(PICTURE * PICTURE * 4);
  for (let i = 0; i < PICTURE * PICTURE; i++) {
    const sum = [0, 0, 0, 0];
    for (let k = 0; k < FINE * FINE; k++) {
      const j = 4 * (((Math.floor(i / PICTURE) * FINE) + Math.floor(k / FINE)) * side + (i % PICTURE) * FINE + (k % FINE)), alpha = px[j + 3]!;
      for (let n = 0; n < 3; n++) sum[n]! += px[j + n]! * alpha;
      sum[3]! += alpha;
    }
    if (sum[3]) out.set([sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[3]!, sum[3]! / (FINE * FINE)], i * 4);
  }
  return out;
}

const drawn = new Map<string, Promise<Uint8ClampedArray<ArrayBuffer> | null>>();
/** The picture of the shape the host calls `id`, asked for and drawn once. null: the host has it no more, or nothing to draw. */
export function plateImage(id: string, color: string | null): Promise<Uint8ClampedArray<ArrayBuffer> | null> {
  const key = `${id} ${color}`;
  const known = drawn.get(key);
  if (known) return known;
  const made = (async () => {
    try {
      return drawShape(await call("plate_shape", { id }), color);
    } catch {
      drawn.delete(key); // another look may find the host free
      return null;
    }
  })();
  drawn.set(key, made);
  if (drawn.size > KEEP) drawn.delete(drawn.keys().next().value!);
  return made;
}
