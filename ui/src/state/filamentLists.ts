// What the filament window offers before the user has a list of their own. Anything else can be typed, and is offered from then on.

/** Material types as OrcaSlicer and the makers write them, the most used first. */
export const COMMON_MATERIALS = [
  "PLA", "PLA+", "PLA Silk", "PLA-CF", "PETG", "PETG-CF", "ABS", "ASA", "TPU", "PC", "PA", "PA-CF", "HIPS", "PP", "PVA",
] as const;

/** Makers sold in most shops, and the ones of Argentina (3N3, Grilon3, GST3D, Hellbot, Printalot) and Brazil (3D Fila, Voolt3D). */
export const COMMON_BRANDS = [
  "3D Fila", "3N3", "Anycubic", "Bambu Lab", "colorFabb", "Creality", "Elegoo", "Eryone", "eSUN", "Fillamentum", "FormFutura", "Grilon3", "GST3D",
  "Hatchbox", "Hellbot", "Jayo", "Kingroon", "MatterHackers", "Overture", "Polymaker", "Printalot", "Prusament", "Sunlu", "Voolt3D",
] as const;
