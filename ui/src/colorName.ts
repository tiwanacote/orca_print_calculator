// A plain colour word for a filament's hex, to start the "Color" text of a quote row: the slicer only knows #RRGGBB, and no
// customer reads that. A first guess the user can type over, so a dozen words are enough.
import { t } from "./i18n";

export function colorKey(hex: string | null | undefined): string | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i.exec((hex ?? "").trim());
  if (!m) return null;
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min, light = (max + min) / 2;
  if (max < 0.16) return "black";
  if (c < 0.09) return light > 0.86 ? "white" : light < 0.17 ? "black" : "gray";
  const hue = 60 * (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4);
  const vivid = c / max;
  if (hue < 14 || hue >= 345) return light > 0.7 ? "pink" : "red";
  if (hue < 45) {
    if (light > 0.72 && vivid < 0.45) return "beige";
    return max < 0.72 || (vivid < 0.6 && light < 0.62) ? "brown" : "orange";
  }
  if (hue < 68) return vivid < 0.3 && light > 0.72 ? "beige" : "yellow";
  if (hue < 165) return "green";
  if (hue < 200 || (hue < 215 && light > 0.62)) return "cyan";
  if (hue < 255) return "blue";
  if (hue < 295) return "purple";
  return "pink";
}
export const colorName = (hex: string | null | undefined): string => { const k = colorKey(hex); return k ? t(`color.${k}`) : ""; };
