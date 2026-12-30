// The materials that make the whole printer run hotter. OrcaSlicer's own table (MaterialType.cpp) asks a warm chamber for them;
// for the rest (PLA, PETG, PET, TPU, PVA...) the chamber may stay cold, and they draw about what PLA does.
const HOT = new Set("ABS ASA HIPS NAILON NYLON PA PAHT PC PE PEEK PEI PEKK PES PI POM PP PPA PPS PPSU PSU PVDF TPI".split(" "));

/** Whether a material, as a filament preset or a person names it ("PA6-CF", "abs+", "Nylon"), is one of those. */
export const runsHot = (material: string | null | undefined): boolean =>
  (material ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z]+/).some((word) => HOT.has(word));
