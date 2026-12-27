// jsdom has no canvas: this one remembers the pixels put on it and gives a picture named after them.
import { vi } from "vitest";

/** The pictures painted since stubCanvas(), in order. */
export const painted: Uint8ClampedArray[] = [];
/** Until vi.restoreAllMocks() and vi.unstubAllGlobals(). */
export function stubCanvas(): void {
  painted.length = 0;
  let last = 0;
  vi.stubGlobal("ImageData", class { constructor(readonly data: Uint8ClampedArray) {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
    putImageData: ({ data }: { data: Uint8ClampedArray }) => { painted.push(data); last = data.reduce((h, x) => (h * 31 + x) >>> 0, 7); },
  })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => `data:image/png;base64,${btoa(`drawing ${last}`)}`);
}
