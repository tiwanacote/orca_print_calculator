// Pictures of the pieces on the plates, in perspective: all of a plate, or the ones a row of the quote is made of. Drawn here from
// the triangles the host read when the plate was sliced (OrcaSlicer gives a plugin no picture of its own).
import { type Ref, shallowRef, watch } from "vue";
import { call } from "./bridge";

/** `v`: points (x, y, z in mm, float32); `t`: triangles (three point numbers, uint32), both little-endian in base64. `items`: the
 *  solids of the pieces: a mesh, the 3x4 matrix, row by row, that puts it on the plate, its piece, and the key of its part. */
export type PlateShape = { meshes: { v: string; t: string }[]; items: { mesh: number; at: number[]; piece: number; part: string }[] };
/** A solid where it stands on its plate. */
export type Solid = { p: Float32Array; t: Uint32Array; piece: number; part: string; color?: string | null };
/** The pieces of one part a picture shows: how many (the plate's own, again when it has fewer), from which plate, in which colour. */
export type Take = { shape: string; part: string; units: number; color: string | null };

/** Pixels per side: twice the size on the plate's card, for sharp screens; and about 3 cm in print. */
export const PICTURE = 208, PRINTED = 360;
const FINE = 2; // drawn this much bigger, then averaged: smooth edges
const PLAIN = "#9A9AA2"; // a filament with no colour
const MOST = 600_000; // triangles in the picture of a row: more would freeze the page for seconds
type Vec = [number, number, number];

function bytes(b64: string): ArrayBuffer { // a plain loop: Uint8Array.from takes ten times as long, and a detailed piece has megabytes
  const raw = atob(b64), out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out.buffer;
}
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// OrcaSlicer's own view: from the front, a little to the right, looking down.
const TURN = (-60 * Math.PI) / 180, TILT = (32 * Math.PI) / 180;
const AHEAD: Vec = [-Math.cos(TILT) * Math.cos(TURN), -Math.cos(TILT) * Math.sin(TURN), -Math.sin(TILT)];
const RIGHT: Vec = [-Math.sin(TURN), Math.cos(TURN), 0], UP = cross(RIGHT, AHEAD);
const LIGHT: Vec = [-0.35, -0.55, 0.76];

/** The solids of a plate, each with its points in place. */
export function solidsOf(shape: PlateShape): Solid[] {
  const meshes = shape.meshes.map((m) => ({ v: new Float32Array(bytes(m.v)), t: new Uint32Array(bytes(m.t)) }));
  return shape.items.flatMap(({ mesh, at, piece, part }) => {
    const m = meshes[mesh];
    return m ? [{ p: m.v.map((_, i) => { const k = 4 * (i % 3), j = i - (i % 3); return at[k]! * m.v[j]! + at[k + 1]! * m.v[j + 1]! + at[k + 2]! * m.v[j + 2]! + at[k + 3]!; }), t: m.t, piece, part }] : [];
  });
}
function bounds(solids: readonly Solid[]): [Vec, Vec] {
  const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
  for (const { p } of solids) for (let i = 0; i < p.length; i++) {
    const x = p[i]!, r = i % 3;
    if (x < lo[r]!) lo[r] = x;
    if (x > hi[r]!) hi[r] = x;
  }
  return [lo, hi];
}

/** RGBA pixels, `size` x `size`, or null when there is nothing to draw. */
export function draw(solids: readonly Solid[], size: number): Uint8ClampedArray<ArrayBuffer> | null {
  const [lo, hi] = bounds(solids);
  if (![...lo, ...hi].every(Number.isFinite)) return null;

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
  const side = size * FINE, zoom = (side * 0.96) / Math.max(right - left, high - low);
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

  for (const { p, t, color } of solids) {
    const rgb = [1, 3, 5].map((i) => parseInt((color ?? PLAIN).slice(i, i + 2), 16) || 0);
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

  const out = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const sum = [0, 0, 0, 0];
    for (let k = 0; k < FINE * FINE; k++) {
      const j = 4 * (((Math.floor(i / size) * FINE) + Math.floor(k / FINE)) * side + (i % size) * FINE + (k % FINE)), alpha = px[j + 3]!;
      for (let n = 0; n < 3; n++) sum[n]! += px[j + n]! * alpha;
      sum[3]! += alpha;
    }
    if (sum[3]) out.set([sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[3]!, sum[3]! / (FINE * FINE)], i * 4);
  }
  return out;
}

/** The picture as a PNG data URI, with a see-through background; "" where nothing can be drawn. Square, with its empty edges:
 *  sheet designs crop a photo to a square, and this way none cuts a piece. */
function png(px: Uint8ClampedArray<ArrayBuffer> | null, size: number): string {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  if (!px || !ctx) return "";
  canvas.width = canvas.height = size;
  ctx.putImageData(new ImageData(px, size, size), 0, 0);
  return canvas.toDataURL("image/png");
}

/** Pieces of different plates, or some of a plate, side by side in rows, the deepest at the back. */
export function sideBySide(pieces: readonly Solid[][]): Solid[][] {
  const boxes = pieces.map((solids) => { const [lo, hi] = bounds(solids); return { solids, lo, w: hi[0] - lo[0], d: hi[1] - lo[1] }; }).sort((a, b) => b.d - a.d);
  const gap = 0.12 * Math.max(...boxes.map((b) => Math.max(b.w, b.d)));
  const wide = Math.max(...boxes.map((b) => b.w), 1.2 * Math.sqrt(boxes.reduce((n, b) => n + (b.w + gap) * (b.d + gap), 0)));
  let x = 0, y = 0, deep = 0;
  return boxes.map(({ solids, lo, w, d }) => {
    if (x && x + w > wide) { x = 0; y -= deep + gap; deep = 0; }
    const by: Vec = [x - lo[0], y - d - lo[1], -lo[2]];
    x += w + gap;
    deep = Math.max(deep, d);
    return solids.map((s) => ({ ...s, p: s.p.map((v, i) => v + by[i % 3]!) }));
  });
}

/** Keeps what `make` gives for a key, asked for once. One that failed is asked for again. `most`: remembered at a time. */
function remember<T>(most: number, make: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const kept = new Map<string, Promise<T>>();
  return (key) => {
    const known = kept.get(key);
    if (known) return known;
    const made = make(key);
    kept.set(key, made);
    made.catch(() => kept.delete(key));
    if (kept.size > most) kept.delete(kept.keys().next().value!);
    return made;
  };
}
const pause = (): Promise<void> => new Promise((r) => setTimeout(r)); // several pictures in a row leave the page alive
const solidsFrom = remember(12, async (id) => solidsOf(await call("plate_shape", { id })));
const paint = async (solids: readonly Solid[], size: number): Promise<string> => { await pause(); return png(draw(solids, size), size); };
const plateFrom = remember(40, async (key) => {
  const [id, color] = JSON.parse(key) as [string, string | null];
  return paint((await solidsFrom(id)).map((s) => ({ ...s, color })), PICTURE);
});
const piecesFrom = remember(200, async (key) => {
  const takes = JSON.parse(key) as Take[], pieces: Solid[][] = [], left = new Map<string, Set<number>>();
  let triangles = 0;
  for (const { shape, part, units, color } of takes) {
    const all = await solidsFrom(shape), own = new Map<number, Solid[]>();
    for (const s of all) if (s.part === part) own.set(s.piece, [...(own.get(s.piece) ?? []), { ...s, color }]);
    const of = [...own.values()], rest = left.get(shape) ?? new Set(all.map((s) => s.piece));
    for (let i = 0; i < units; i++) {
      const piece = of[i % of.length];
      if (!piece) throw new Error("no such part");
      triangles += piece.reduce((n, s) => n + s.t.length / 3, 0);
      if (triangles > MOST) return "";
      pieces.push(piece);
      rest.delete(piece[0]!.piece);
      if (i >= of.length) rest.add(-1); // the same piece twice: not in the same place
    }
    left.set(shape, rest);
  }
  const whole = left.size === 1 && [...left.values()].every((rest) => !rest.size); // a plate taken whole stays as it lies
  return paint((whole ? pieces : sideBySide(pieces)).flat(), PRINTED);
});
const orNone = (made: Promise<string>): Promise<string> => made.catch(() => "");
/** All the pieces of the plate whose shape the host calls `id`, as a data URI; "" when the host has it no more. */
export const plateImage = (id: string, color: string | null): Promise<string> => orNone(plateFrom(JSON.stringify([id, color])));
/** The pieces taken from the plates, as a data URI; "" with none, or when one of them is not to be had. */
export const piecesImage = (takes: readonly Take[]): Promise<string> => (takes.length ? orNone(piecesFrom(JSON.stringify(takes))) : Promise.resolve(""));

/** The colour the plate uses most of. OrcaSlicer does not say which filament a piece uses. */
export const mainColor = (slots: readonly { grams: number | null; color: string | null }[]): string | null => [...slots].sort((a, b) => (b.grams ?? 0) - (a.grams ?? 0))[0]?.color ?? null;

/** The picture `make` gives, drawn again when `key` changes. null while the first one is on its way. */
export function usePicture(key: () => string, make: () => Promise<string>): Ref<string | null> {
  const src = shallowRef<string | null>(null);
  watch(key, async (_, __, onCleanup) => {
    let current = true;
    onCleanup(() => { current = false; });
    const made = await make();
    if (current) src.value = made;
  }, { immediate: true });
  return src;
}
