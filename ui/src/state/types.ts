// Shared state shapes (docs/ux.md §5.1). Bridge payloads the UI assumes; see the T4.2 report for assumptions.
import type { ChannelDef } from "../engine/channels";
import type { Lang } from "../i18n";
import type { MatchSource, SlotOverride, SpoolmanFilament, SpoolmanSpool } from "../engine/match";
import type { ChannelQuote, DiscountTier, FailureRule, PrettyMode, QuoteExtra, QuoteInput, QuoteMachine, QuoteResult, QuoteSlot, QuoteTax } from "../engine/quote";

export type { ChannelDef, DiscountTier, PrettyMode, QuoteExtra, QuoteInput, QuoteResult, QuoteSlot, QuoteTax, SlotOverride };

export type View = "calc" | "quotes" | "stock" | "settings";
export type { Lang };
export type ShippingMode = "none" | "customer" | "absorbed"; // "none" maps to engine {mode:"customer", minor:0}

/** `printerPreset`: the selected printer preset's name (absent from an older host).
 *  `printerModels`: the models of the printers the user has in OrcaSlicer (absent from an older host). */
export type HostInfo = { projectName: string | null; printerModel: string | null; printerVendor: string | null; printerPreset?: string | null; printerModels?: string[]; pluginVersion: string; appLanguage?: string | null };
export type HostSlot = {
  n: number; preset: string; grams: number | null; color: string | null; costPerKg: number | null; notes: string; material: string | null;
  /** Page-only choices for a row with no preset identity. Replacing the plates discards them. */
  manual?: { minor: number; currency: string }; filament?: Filament;
};
/** A filament the shop buys (Settings › Costs). `name`: the maker's name for the color. `color`: "#rrggbb". `minor`: what a kg of it
 *  costs; null = the general cost (Defaults.filamentPerKgMinor). A quote keeps its own copy, so changing the list never changes it. */
export type Filament = { key: string; material: string; brand: string; name: string; color: string | null; minor: number | null };
/** Filament use of a plate: `known` (a slot reported a weight), `zero` (the file states 0 g), `missing` (no usable data: never free). */
export type Consumption = "known" | "zero" | "missing";
export type HostPlate = {
  index: number; name: string | null; seconds: number | null; stale: boolean;
  /** What to ask plate_shape for, to draw the pieces (plateShape.ts). null, or absent from an older host: no picture. */
  shape?: string | null;
  /** Absent only from an older host: read as `known` with slots, `missing` without. */
  consumption?: Consumption;
  slicedAt: string | null /* ISO time the host captured it */; source: "slice" | "file" | "manual"; fileName: string | null; slots: HostSlot[];
  /** The pieces on one print of it, grouped by part. null, or absent from an older host: they could not be counted. */
  parts?: HostPart[] | null;
  /** The printer it was sliced for, as its G-code or file says. null, or absent from an older host: not known. */
  printer?: { model: string } | null;
  /** °C of the bed on the first layer. null, or absent from an older host: not known, so never taken for a cold one. */
  bedTemp?: number | null;
};
/** `key` stays the same over new slices of an unchanged model. `volumeMm3`: one piece's; null = not known (an imported file). */
export type HostPart = { key: string; name: string; pieces: number; volumeMm3: number | null };
/** Settings, "after slicing": what the parts nobody touched yet become. A plate that mixes parts is a product, every part is a
 *  loose one, or none is quoted until it is added. A manual entry is always a loose part. */
export type QuoteStart = "product" | "parts" | "empty";
/** A HostPart as quoted: `volume` in whole thousandths of a mm³ (0 = not known). */
export type PlatePart = { key: string; name: string; pieces: number; volume: number };
/** A row of the quote the user built or edited (state/items.ts). `id`: "prod:" and an id of its own, or "part:" and the part's key.
 *  A name or quantity not typed is absent: a loose part then follows its plates. `of[].name`: what a part was called, to tell which
 *  one is missing when its plate goes. */
export type DraftRow = { id: string; name?: string; quantity?: number; /** Typed for the whole row, or for one part of a product. Absent: worked out. */ markupBp?: number; of: { key: string; name: string; units: number; markupBp?: number }[] };
/** What the user set on one plate. `copies`: only quotes from before items. `pieces`: typed for a plate nobody could count.
 *  `printer`: the listed printer picked for it, and the model the plate was sliced for then (state/printers.ts slicedFor). */
export type PlateControl = { include: boolean; copies: number; pieces?: number; printer?: { id: string; slice: string } };
/** `presetToSpool`: Spooler's presets made for one spool (profiles.json `spools`); absent from an older host.
 * `readError`: Spooler runs but its files could not be read (`denied`); url and links are then empty. */
export type SpoolerInfo = { url: string | null; presetToFilament: Record<string, number>; presetToSpool?: Record<string, number>; readError?: string } | null;
export type SpoolmanSpoolRow = SpoolmanSpool & { remainingWeight?: number | null };
export type SpoolmanData = { currency: string | null; filaments: SpoolmanFilament[]; spools: SpoolmanSpoolRow[] };
/** `unreadable`: names of saved files ("settings", "quotes") that exist but could not be read; the host refuses to overwrite them. */
/** `unloaded`: of those, the ones not read only because the host had no storage folder yet (read again before a save). */
/** `spoolerLooked`: the folders the host searched for Spooler's files, shown when it isn't found; absent from an older host. */
export type HostState = { host: HostInfo; plates: HostPlate[]; settings: Settings | null; quotes: SavedQuote[] | null; spooler: SpoolerInfo; spoolerLooked?: string[]; /** Spooler on the plugin mesh: running, stale, other_process, newer, incompatible, update or absent. */ spoolerState?: string; unreadable?: string[]; unloaded?: string[]; /** Damaged files the host restored from their .bak, or had to start empty; told once. */ restored?: string[]; reset?: string[]; /** Held by another window at this read (also in unloaded); asked again. */ busy?: string[]; /** On a folder that cannot lock: never written. */ noLock?: string[]; /** Where exports are written; null before storage. */ exportsDir?: string | null };

/** A printer of the workshop. `watts`: its average power with materials like PLA. `hotWatts`: with those that need heat, like ABS
 *  (none: the same power). `coldBedBp`: how much lower a cold bed makes either one (state/printers.ts powerOf). `model`:
 *  OrcaSlicer's name for it, to know its plates; absent: the key is the model (profiles from before printers had a name). */
export type PrinterProfile = {
  watts: number | null; acquisitionMinor: number | null; lifetimeHours: number | null; name?: string; model?: string;
  hotWatts?: number | null; coldBedBp?: number | null;
};
export type CatalogExtra = { key: string; label: string; unitMinor: number; qtyE3: number; per: "piece" | "plate" | "order"; /** Units on hand at qty scale (E3); absent or null = stock not tracked. */ stockE3?: number | null };
/** Logo (PNG/JPEG data URI or "") and company details printed on the quote sheet. */
export type SheetBrand = { logo: string; taxId: string; phone: string; email: string; website: string; address: string; payment: string; accent: string };
export type SheetTemplate = { id: string; name: string };
export type Defaults = {
  /** A kg of any filament that is not chosen from the list, or has no price there; null = not set. */
  filamentPerKgMinor: number | null;
  energyPerKwh: string | null; // canonical "0.95" (dot decimal, major units); null = not set
  failureBp: number;
  maintenancePerHourMinor: number; fixedPerPrintHourMinor: number;
  laborPerHourMinor: number | null; laborMinutes: number; setupMinutes: number;
  targetMarginBp: number; targetMarkupBp?: number; pretty: PrettyMode; minOrderMinor: number;
  /** The profit asked of each printer a day (0 = none: the markup sets the prices), and the hours of that day, in hundredths:
   *  with somebody to change the plates, and with nobody (engine/daily.ts). */
  dailyProfitMinor: number; workday: { attended: number; unattended: number };
  shipping: { mode: ShippingMode; minor: number }; discountTiers: DiscountTier[];
  /** The customer's tax; a rate of 0 is none (the name and the choices are kept for when it is set). */
  tax: QuoteTax;
};
export type OverridableKey = keyof Defaults;
export type CsvSeparator = "auto" | "comma" | "semicolon";
export type Settings = {
  version: 1; onboarded: boolean; language: Lang; currency: string | null; defaultsCurrency: string | null;
  /** CSV exports: "auto" follows the page language (";" and decimal comma where Excel expects them). Absent in older files. */
  csvSeparator?: CsvSeparator;
  spoolman: { url: string; /** While url is empty: the server the slot picks were made on. */ picksUrl?: string; /** Seconds between Spoolman re-reads while the page shows; 0 = off. */ refreshS?: number }; defaults: Defaults;
  channels: ChannelDef[]; comparedChannelIds: string[]; defaultChannelId: string;
  printers: Record<string, PrinterProfile>; // key = an id, or the printer model
  slotOverrides: Record<string, SlotOverride>; // key = filament preset name (picks made before slotSpools; still honoured)
  /** The spool (or a filament with no spool) picked for a filament slot, key = slotSpoolKey(printer preset, slot number). Absent in older files. */
  slotSpools: Record<string, SlotSpool>;
  filaments: Filament[];
  /** The filament last chosen for an OrcaSlicer preset and color: pickKey() -> Filament.key. */
  filamentPicks: Record<string, string>;
  manualPrices: Record<string, number>; // key = preset; minor units per kg. Typed before `filaments`; they hold until one is chosen
  extrasCatalog: CatalogExtra[];
  /** Absent: "product". */
  quoteStart?: QuoteStart;
  sheet: { shopName: string; footer: string; validityDays: number; nextNo: number; /** The "Made with Orca Print Calculator" line; absent in older files (shown). */ showMade?: boolean;
    /** Sheet design in use: a built-in id or one of `templates`. Absent: the classic one. The HTML of `templates` is kept in files of its own, never here. */
    templateId?: string; templates?: SheetTemplate[];
    /** Texts for the fields a design adds ({{field:Name}}), by name; a quote can override each. */
    fields?: Record<string, string> } & SheetBrand;
  ui: { open: Record<string, boolean>; sheetMode: "itemized" | "summary"; /** The calculator shows amounts with no decimals (state/amounts.ts). */ wholeAmounts?: boolean };
  /** Rows from an older or hand-edited file that this version could not read. Written back untouched, never deleted. */
  invalid?: Record<string, unknown>;
};
/** `preset`: the slot's filament preset when it was picked; a slot that now loads another preset ignores the pick. */
export type SlotSpool = { filamentId: number; spoolId?: number; preset?: string };
/** Where a slot's filament comes from: chosen from the list, or nothing chosen and priced by the general cost, a typed price or the OrcaSlicer preset. */
export type SlotSource = "list" | "general" | "manual" | "preset" | "none";
/** `filamentId`, `spoolId`, `spoolPinned`, `server` and the sources of MatchSource: quotes saved while Spoolman gave the prices. Never written now. */
/**
 * `seconds`, `gramsMg` and `pricePerKgMinor` are the engine's numbers: an unknown value is stored as 0. The optional flags say
 * whether each was really known (absent on quotes saved before they existed: see state/completeness.ts).
 */
export type PlateSnapshot = {
  index: number; name: string | null; seconds: number; secondsKnown?: boolean; consumption?: Consumption;
  /** A manual entry (typed weight and time, no sliced file): it can be edited or removed on the open quote. */
  manual?: boolean;
  /** Normalized local inventory identity. Kept out of the engine input and customer documents. */
  server?: string;
  /** The printer it was priced with: its key and name in the shop's list then, and what its slice said. Absent on older quotes. */
  printer?: { id: string | null; name: string; model: string | null };
  /** As in the engine input: only when it is not the quote's own (costs.machine). */
  machine?: QuoteMachine;
  /** HostPlate.bedTemp, to price it again with today's printers. */
  bedTemp?: number;
  /** The pieces on it with the names the host gave them; the quote's own names are in input.items. */
  parts?: PlatePart[];
  slots: (QuoteSlot & {
    color: string | null; material?: string | null; source: SlotSource | MatchSource; priceSource?: SlotMatchView["priceSource"] | "spool" | "filament";
    /** The filament chosen for it, as it was: what to buy again for the same order. */
    filament?: Filament;
    filamentId?: number | null; spoolId?: number | null; spoolPinned?: boolean; gramsKnown?: boolean; priceKnown?: boolean;
  })[];
};
/** Frozen with a saved quote. The logo is not: it is large and belongs to the shop, so it always comes from settings. */
export type SheetDetails = { shopName: string; footer: string; validityDays: number; fields?: Record<string, string> } & Partial<Omit<SheetBrand, "logo">>;
/** What the customer reads on one row of the sheet, typed for this quote. `photo` and `drawing` are ids of kept files: the picture
 *  the user gave the row, and the one drawn of its pieces when the quote was saved. The sheet shows the first there is, or, with
 *  `noPhoto`, none (state/sheet.ts shownPhoto). */
export type RowDetails = { label?: string; material?: string; color?: string; photo?: string; drawing?: string; noPhoto?: true };
/** Sheet edits that belong to one quote. Row keys: the plate index (itemized sheet), "all" (the summary's single row) or the id of
 *  a product or loose part.
 *  Read it through cleanDetails: it comes from a file. */
export type QuoteDetails = { templateId?: string; rows?: Record<string, RowDetails>; fields?: Record<string, string> };
export type SavedQuote = {
  /** Saved while a field was invalid. Only its last valid value was persisted. */
  needsReview?: boolean;
  id: string; no: number; createdAt: string; updatedAt: string;
  title: string; customer: string; note: string;
  currency: string; channelId: string; plates: PlateSnapshot[];
  input: QuoteInput; // frozen; reopening recomputes from this exactly
  summary: { channelName: string; price: number; grandTotal: number; marginBp: number; quantity: number };
  /** Shop name, footer and validity as they were at save time. Absent on quotes saved before this field existed (the sheet then uses today's settings). */
  sheet?: SheetDetails;
  details?: QuoteDetails;
};
export type Draft = {
  needsReview?: boolean;
  /** Which working quote this is: a new one (blank, opened, closed) gets the next number; edits keep it. Never saved. */
  gen: number;
  initialTitle?: string;
  quoteId: string | null; title: string; customer: string; note: string;
  /** The saved quote's own sheet edits, carried so that saving the calculation keeps them. Changed only by saveDetails. */
  details?: QuoteDetails;
  /** Exact row opened or saved by this draft. Follows draft Undo, never sent to the host. */
  quoteRevision?: string;
  channelId: string; quantity: number; unitsPerSet: number;
  plates: Record<number, PlateControl>;
  /** The rows the user built or edited, and the parts taken out of the quote. The other rows are worked out (state/items.ts). */
  rows?: DraftRow[];
  out?: string[];
  /** Pieces a full plate takes of a part, by its key, typed when the plate quoted is not full (QuotePlatePart.full). */
  full?: Record<string, number>;
  /** An open quote from before items: priced by runs of its plates, with `quantity`, `unitsPerSet` and the plates' copies. */
  byPlates?: boolean;
  overrides: Partial<{ [K in OverridableKey]: Defaults[K] }>; // keys of Defaults the user changed for this quote
  /** Filaments with values of this quote's own, by key: edited for it, or not in the shop's list. */
  filaments?: Record<string, Filament>;
  /** Choices this quote makes over the remembered ones, by pickKey(); "" = the general cost. */
  filamentPicks?: Record<string, string>;
  extras: QuoteExtra[]; discountTiers: DiscountTier[];
  frozenPlates: PlateSnapshot[] | null; // set when a saved quote is open
  /** Currency of the open saved quote: it renders and computes in its own currency, not today's. */
  currency?: string | null;
  /** The saved quote's whole engine input and the defaults read back from it: while set, they replace today's settings. */
  frozenInput?: QuoteInput | null;
  frozenDefaults?: Defaults | null;
  /** Calculation retained after releasing frozenInput, and how it charged failures (a choice before calc 9). An empty stamp preserves a pre-versioned quote. */
  calculation?: Pick<QuoteInput, "calc"> & { failure?: FailureRule };
  /** Current settings explicitly applied to this saved quote. Calculator edits can still change this copy. */
  applied?: {
    currency: string;
    printer: Pick<HostInfo, "printerModel" | "printerVendor">;
    settings: Pick<Settings, "printers" | "channels" | "defaultChannelId" | "comparedChannelIds">;
  };
  /** Currency of the cost overrides retained by Use current slice. */
  sliceCurrency?: string;
};

export type SpoolmanState = "unset" | "connecting" | "ok" | "offline";

/** One filament slot ready to render (chips, material rows). "saved": a quote's price from a source this version no longer has. */
export type SlotMatchView = {
  plateIndex: number; slot: HostSlot; key: string; source: SlotSource | "saved"; filament: Filament | null;
  pricePerKg: number | null; // major units, null = no price
  rate?: QuoteSlot["rate"];
  priceSource: "list" | "general" | "manual" | "preset" | "saved" | null;
};

export type NotCounted =
  | { kind: "energy" | "labor" | "wear" }
  | { kind: "time" | "consumption"; plate: number }
  | { kind: "grams"; plate: number; slot: number };

export type SelectedChannel = ChannelQuote | null;
