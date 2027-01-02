// Dev-harness fixtures. Never imported by production code (main.ts loads mock/ only under import.meta.env.DEV).
import type { Filament, HostInfo, HostPart, HostPlate, HostSlot, SavedQuote, Settings, SpoolerInfo, SpoolmanData } from "../state/types";
import { defaultSettings } from "../state/defaults";
import { deriveQuote } from "../state/derive";
import type { Draft } from "../state/types";
import { newDraft } from "../state/defaults";
import { pickKey } from "../state/filaments";

export const HOST: HostInfo = { projectName: "Desk organizer", printerModel: "Snapmaker U1", printerVendor: "Snapmaker", printerPreset: "Snapmaker U1 (0.4 nozzle)", printerModels: ["Bambu Lab A1 mini", "Prusa MK4S", "Snapmaker U1"], pluginVersion: "0.1.0" };
export const BAMBU_HOST: HostInfo = { projectName: "Gridfinity bins", printerModel: "Bambu Lab X1 Carbon", printerVendor: "BBL", pluginVersion: "0.1.0" };

const slot = (n: number, preset: string, grams: number | null, color: string, costPerKg: number | null, material = "PLA"): HostSlot => ({ n, preset, grams, color, costPerKg, notes: "", material });
/** What a slice made with that host says of its printer. */
export const slicedOn = (h: HostInfo): { model: string } => ({ model: h.printerModel! });
const AT = (h: number, m: number): string => { const d = new Date(); d.setHours(h, m, 0, 0); return d.toISOString(); };

const PLA = "Generic PLA @U1";
const PETG = "Generic PETG (#12)";

// The host never sends plate names (no Orca API for them yet): they stay null here too, as in tests/contract/*.json, so the
// harness shows what Orca will show. `shape`: a sample of mock/shapes.ts.
export const plates = (): HostPlate[] => [
  { index: 0, name: null, seconds: 8040, stale: false, shape: "vase", slicedAt: AT(14, 32), source: "slice", fileName: null, consumption: "known", parts: null, printer: slicedOn(HOST), bedTemp: 65, slots: [slot(1, PLA, 88, "#E8E8E8", 24), slot(2, PETG, 41, "#2E6FBF", 30, "PETG")] },
  { index: 1, name: null, seconds: 9300, stale: false, shape: "bases", slicedAt: AT(14, 33), source: "slice", fileName: null, consumption: "known", parts: null, printer: slicedOn(HOST), bedTemp: 65, slots: [slot(1, PLA, 150, "#E8E8E8", 24)] },
  { index: 2, name: null, seconds: 8700, stale: false, shape: "mixed", slicedAt: AT(14, 35), source: "slice", fileName: null, consumption: "known", parts: null, printer: slicedOn(HOST), bedTemp: 65, slots: [slot(1, PLA, 80, "#E8E8E8", 24), slot(2, PETG, 42, "#2E6FBF", 30, "PETG")] },
];

/** Plates whose pieces were counted: 12 of one part, a second part on its own plate, and one that mixes it with a third; then the
 *  sides and the bases of a desk organizer, each on its own plate, and a plate with every piece of a lamp; and a wide, low tray (2 in
 *  3 h) and a small hook (20 in 10 h), which fill a night so differently. */
export const countedPlates = (which: readonly ("sku" | "clip" | "mixed" | "sides" | "bases" | "lamp" | "trays" | "hooks")[]): HostPlate[] => {
  const sku = { key: "5b1f0c2a9d3e", name: "SKU 3-452", pieces: 12, volumeMm3: 9200 }, clip = { key: "a07c44e1b6f2", name: "Clip", pieces: 30, volumeMm3: 1150 };
  const of = { sku: [sku], clip: [clip], mixed: [{ key: "c93e5d7f1a48", name: "SKU 5-210", pieces: 4, volumeMm3: 8400 }, { ...clip, pieces: 10 }],
    sides: [{ key: "51de00000001", name: "Side", pieces: 12, volumeMm3: 24000 }], bases: [{ key: "ba5e00000001", name: "Base", pieces: 6, volumeMm3: 41000 }],
    trays: [{ key: "72a400000001", name: "Tray", pieces: 2, volumeMm3: 48000 }], hooks: [{ key: "400c00000001", name: "Hook", pieces: 20, volumeMm3: 7000 }],
    lamp: [["1a0000000001", "Lamp foot", 1, 60000], ["1a0000000002", "Lamp arm", 2, 22000], ["1a0000000003", "Shade", 1, 75000], ["1a0000000004", "Hinge", 4, 1800]].map(([key, name, pieces, volumeMm3]) => ({ key, name, pieces, volumeMm3 }) as HostPart) };
  const grams = { sku: 142, clip: 45, mixed: 62, sides: 357, bases: 305, lamp: 232, trays: 120, hooks: 175 }, seconds = { sku: 21600, clip: 7200, mixed: 9600, sides: 28800, bases: 25200, lamp: 31500, trays: 10800, hooks: 36000 };
  return which.map((k, index) => ({ ...plates()[0]!, index, shape: k, seconds: seconds[k], parts: of[k], slots: [slot(1, PLA, grams[k], "#E8E8E8", 24)] }));
};

export const spooler = (): SpoolerInfo => ({ url: "http://192.168.1.10:7912", presetToFilament: { [PLA]: 3 } });

const FIL: [number, string, string, string, number, string][] = [
  [1, "Prusament", "PLA Galaxy Black", "PLA", 129.9, "#222222"], [2, "Polymaker", "PolyTerra PLA Cotton White", "PLA", 99, "#F3F3F1"],
  [3, "eSun", "PLA+ White", "PLA", 89.9, "#FFFFFF"], [4, "Sunlu", "PLA Silk Gold", "PLA", 109, "#D4AF37"],
  [12, "Overture", "PETG Blue", "PETG", 119, "#2E6FBF"], [13, "Polymaker", "PolyLite PETG Grey", "PETG", 124, "#8A8A8A"],
  [20, "Sunlu", "TPU 95A Black", "TPU", 159, "#1A1A1A"], [21, "Bambu Lab", "ASA Black", "ASA", 169, "#111111"],
];
// What is left on each sample spool (g of 1000): full, half, low and one Spoolman cannot weigh (null); the plate links #3 (half) and #5 (unknown).
const LEFT = [1000, 610, 470, 835, null, 655, 430, 910, 520, 70, 450, 395, 340, 285];
export const spoolman = (): SpoolmanData => ({
  currency: "BRL",
  filaments: FIL.map(([id, vendor, name, material, price, colorHex]) => ({ id, vendor, name, material, price, weight: 1000, colorHex })),
  spools: Array.from({ length: 14 }, (_, i) => {
    const f = FIL[i % FIL.length]!;
    return { id: i + 1, filamentId: f[0], price: f[4] + (i % 3) * 5, initialWeight: 1000, archived: i === 13, lastUsed: `2026-1${i % 2}-0${(i % 9) + 1}T10:00:00Z`, remainingWeight: LEFT[i] };
  }),
});

/** The shop's filaments: one with no price of its own takes the general cost. The sample plates load the white PLA and the blue PETG. */
export const filaments = (): Filament[] => [
  { key: "fil-white", material: "PLA", brand: "Sunlu", name: "Cotton White", color: "#F3F3F1", minor: 9990 },
  { key: "fil-blue", material: "PETG", brand: "Overture", name: "Ocean Blue", color: "#2E6FBF", minor: 12400 },
  { key: "fil-black", material: "PLA", brand: "Prusament", name: "Galaxy Black", color: "#222222", minor: 12990 },
  { key: "fil-gold", material: "PLA Silk", brand: "Sunlu", name: "Royal Gold", color: "#D4AF37", minor: 10900 },
  { key: "fil-green", material: "PLA", brand: "3D Fila", name: "Mint Green", color: "#7BC8A4", minor: null },
  { key: "fil-tpu", material: "TPU", brand: "Voolt3D", name: "", color: "#1A1A1A", minor: 15900 },
];
export const filamentPicks = (): Record<string, string> => ({ [pickKey(PLA, "#E8E8E8")!]: "fil-white", [pickKey(PETG, "#2E6FBF")!]: "fil-blue" });

/** As before any filament cost is set: every slot falls back to what its OrcaSlicer preset costs. */
export const withoutFilaments = (s: Settings): Settings => ({ ...s, filaments: [], filamentPicks: {}, defaults: { ...s.defaults, filamentPerKgMinor: null } });

export function settings(over: Partial<Settings> = {}): Settings {
  const s = defaultSettings("BRL", "Direct");
  return {
    ...s, onboarded: true, spoolman: { url: "http://192.168.1.10:7912" },
    filaments: filaments(), filamentPicks: filamentPicks(),
    defaults: { ...s.defaults, filamentPerKgMinor: 9000, energyPerKwh: "0.95", laborPerHourMinor: 3000, targetMarginBp: 3000 },
    channels: [
      s.channels[0]!,
      { id: "store", name: "Online store", taxBp: 600, surchargeMinor: 0, tiers: [{ minMinor: 0, pctBp: 500, fixedMinor: 100, shippingMinor: 0 }] },
    ],
    comparedChannelIds: ["direct", "store"], defaultChannelId: "store",
    printers: { "Snapmaker U1": { watts: 120, acquisitionMinor: 450000, lifetimeHours: 5000 } },
    sheet: { ...s.sheet, shopName: "Studio Layer", footer: "Payment on delivery. Lead time 5 days.", validityDays: 15, nextNo: 43, phone: "+55 11 5550-0100", email: "hello@studiolayer.example", address: "Rua das Camadas, 120\nSão Paulo, SP" },
    ...over,
  };
}

/** Saved quotes are built with the real engine so they never drift from it. */
/** Two quotes from before products and loose parts: priced by whole plates, one quantity. */
export function savedQuotes(): SavedQuote[] {
  const s = settings();
  const draft: Draft = { ...newDraft(s), byPlates: true, quantity: 10, title: "Desk organizer", customer: "Ana Souza" };
  const d = deriveQuote({ settings: s, draft, plates: plates(), host: HOST, currency: "BRL" });
  const sel = d.selected;
  if (!d.result.ok || !sel || !sel.ok) return [];
  const mk = (id: string, no: number, day: number): SavedQuote => ({
    id, no, createdAt: `2026-11-0${day}T12:00:00Z`, updatedAt: `2026-11-0${day}T12:00:00Z`, title: "Desk organizer", customer: "Ana Souza", note: "",
    currency: "BRL", channelId: d.selectedChannelId, plates: d.snapshots, input: d.quoteInput,
    summary: { channelName: sel.name, price: sel.price, grandTotal: sel.grandTotal, marginBp: sel.marginBp, quantity: 10 },
  });
  return [mk("q-a", 41, 3), mk("q-b", 42, 8)];
}
