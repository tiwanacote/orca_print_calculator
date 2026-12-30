<script setup lang="ts">
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Checkbox from "@orca-plugins/ui-foundation/src/ui/Checkbox.vue";
import { computed, nextTick, ref, useId, watch } from "vue";
import { LEGACY_CALC, PIECE_CALC, type PlateRow } from "../../engine/quote";
import { duration, grams, money, slicedTime, date } from "../../format";
import { t } from "../../i18n";
import { plateGrams, plateSeconds } from "../../state/completeness";
import { savedOf } from "../../state/dirty";
import { isManual, openManualEntry } from "../../state/manual";
import { MAX_PIECES, isOwn, ownKey } from "../../state/items";
import { plateShares } from "../../engine/items";
import { currency, derived, locale, quoteItems, setPlateControl, store } from "../../state/store";
import { mainColor, plateImage, usePicture } from "../../plateShape";
import type { HostPlate, PlateSnapshot, SlotMatchView } from "../../state/types";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import Stepper from "../base/Stepper.vue";
import FilamentChip from "./FilamentChip.vue";
import MaterialRow from "./MaterialRow.vue";
import PlatePrinter from "./PlatePrinter.vue";
import { pickRequest } from "./pickRequest";
import { UNKNOWN } from "./slots";

const props = defineProps<{ plate: HostPlate | PlateSnapshot; row: PlateRow | null; matches: SlotMatchView[]; include: boolean; copies: number; stale: boolean; frozen: boolean }>();
const emit = defineEmits<{ "update:include": [value: boolean] }>();

const id = `plate-${props.plate.index}-${useId()}`;
const open = ref(false);
const list = ref<HTMLElement | null>(null);
const n = computed(() => props.plate.index + 1);
const host = computed(() => ("slicedAt" in props.plate ? props.plate : null));
const manual = computed(() => isManual(props.plate));
const title = computed(() => (props.plate.name ? t("plate.titleNamed", { n: n.value, name: props.plate.name }) : t("plate.title", { n: n.value })));
const seconds = computed(() => plateSeconds(props.plate));
const totalGrams = computed(() => plateGrams(props.plate, props.matches.map((m) => m.slot.grams)));
/** The pieces in perspective. A plate sliced here has them; a typed or imported one, or a saved quote, does not. */
const shape = computed(() => host.value?.shape ?? "");
const color = computed(() => mainColor(host.value?.slots ?? []));
const picture = usePicture(() => `${shape.value} ${color.value}`, () => (shape.value ? plateImage(shape.value, color.value) : Promise.resolve("")));
const pictured = computed(() => !!shape.value && picture.value !== ""); // its place is kept while it is drawn
const provenance = computed(() => {
  const h = host.value;
  if (!h) return "";
  if (h.source === "file" && h.fileName) return t("plate.fromFile", { file: h.fileName });
  return h.slicedAt ? t("plate.slicedAt", { time: slicedTime(h.slicedAt, locale.value) }) : "";
});
const savedDate = computed(() => {
  const q = savedOf();
  return q ? date(q.updatedAt, locale.value) : "";
});

watch(() => pickRequest.seq, () => { if (pickRequest.plate === props.plate.index) open.value = true; });
// a cost that leaves out an unknown time or weight is partial, and says so
const partial = computed(() => !!props.row && (seconds.value === null || totalGrams.value === null));
// calc 4, several pieces per run: this plate's share of one piece, so the plate that drives the cost stands out
const perPiece = computed(() => (props.include && props.row && store.draft.unitsPerSet > 1 && (derived.value.quoteInput.calc ?? LEGACY_CALC) >= PIECE_CALC ? props.row.pieceMinor : null));
const byItems = computed(() => derived.value.items !== null);
/** The parts on the plate. Their count is OrcaSlicer's: it changes there, not here. A manual entry says it in its own window. */
const parts = computed(() => derived.value.snapshots.find((p) => p.index === props.plate.index)?.parts ?? []);
const counted = computed(() => parts.value.filter((p) => !isOwn(p.key) && !(manual.value && p.pieces === 1)));
/** A plate nobody could count is one part whose pieces are typed here. */
const own = computed(() => (byItems.value ? parts.value.find((p) => p.key === ownKey(props.plate.index)) : undefined));
/** One product takes the plate whole: it costs the plate, however that is split. */
const whole = computed(() => {
  const rows = quoteItems.value.rows.filter((r) => r.parts.some((x) => parts.value.some((p) => p.key === x.key))), [only] = rows;
  return rows.length === 1 && parts.value.every((p) => only!.parts.some((x) => x.key === p.key && x.units === p.pieces && x.plates.length === 1));
});
const mixed = computed(() => (byItems.value && props.include && parts.value.length > 1 && !whole.value ? t(plateShares({ parts: parts.value }).byCount ? "parts.mixedCount" : "parts.mixed") : ""));
const unpriced = computed(() => props.include && props.matches.some((m) => m.pricePerKg === null));

async function toggle(slotN: number): Promise<void> {
  open.value = !open.value;
  if (!open.value) return;
  await nextTick();
  list.value?.querySelectorAll<HTMLElement>(".mrow")[props.matches.findIndex((m) => m.slot.n === slotN)]?.focus();
}
</script>

<template>
  <article class="card" :class="{ off: !include, pictured }" :aria-label="title">
    <Checkbox binary class="inc" :model-value="include" :aria-label="t('plate.include', { n })" @update:model-value="(v: boolean) => emit('update:include', v)" />
    <OuiIcon class="thumb" :icon="I.plate" :size="22" tile :tone="include ? 'cobalt' : 'neutral'" />
    <div class="main">
      <div class="head">
        <h3 class="oui-strong oui-truncate">{{ title }}</h3>
        <span v-if="manual" class="oui-chip" data-testid="manual-chip">{{ t("manual.chip") }}</span>
        <Button v-if="manual" text severity="secondary" size="small" type="button" class="edit-manual" data-testid="manual-edit" :aria-label="t('manual.editLabel', { n })" :title="t('manual.editLabel', { n })" @click="openManualEntry(plate.index)"><OuiIcon :icon="I.edit" :size="14" /><span>{{ t("manual.edit") }}</span></Button>
        <span v-if="frozen && savedDate" class="oui-chip">{{ t("plate.saved", { date: savedDate }) }}</span>
        <span v-else-if="stale" class="oui-chip stale" data-tone="warn" :title="t('plate.staleWhy')">{{ t("plate.stale") }}</span>
      </div>
      <p class="meta oui-meta">
        <span class="num" :class="{ gap: seconds === null }">{{ seconds !== null ? duration(seconds, locale) : t("breakdown.unknown.time") }}</span>
        <span class="sep" aria-hidden="true"> · </span>
        <span class="num" :class="{ gap: totalGrams === null }">{{ totalGrams !== null ? grams(totalGrams, locale) : t("breakdown.unknown.grams") }}</span>
        <template v-if="provenance"><span class="sep" aria-hidden="true"> · </span><span class="prov" :title="provenance">{{ provenance }}</span></template>
      </p>
      <PlatePrinter :plate="plate" :include="include" />
      <p v-if="own && !manual" class="oui-meta what" data-testid="plate-uncounted">{{ t("parts.uncounted") }}</p>
    </div>
    <div class="chips"><!-- DOM order = visual order: checkbox, chips, pieces -->
      <FilamentChip v-for="m in matches" :key="m.slot.n" :slot="m.slot" :match="m" :aria-expanded="open ? 'true' : 'false'" :aria-controls="open ? id : undefined" @toggle="toggle(m.slot.n)" />
    </div>
    <div v-if="own" class="copies">
      <span class="oui-meta" aria-hidden="true">{{ t("parts.piecesShort") }}</span>
      <Stepper :model-value="own.pieces" :min="1" :max="MAX_PIECES" :label="t('parts.pieces', { name: own.name || title, n })" @update:model-value="(v) => setPlateControl(plate.index, { pieces: v })" />
    </div>
    <p v-else-if="copies > 1" class="copies oui-meta num" data-testid="plate-copies">{{ t("common.labelValue", { label: t("plate.copiesLabel"), value: copies }) }}</p>
    <div class="side">
      <p class="cost num"><span v-if="unpriced" class="warn-icon"><OuiIcon :icon="I.error" :size="14" /><span class="oui-sr">{{ t("plate.missingPrice") }} </span></span>
        <span v-if="!include" class="oui-meta">{{ t("plate.excluded") }}</span>
        <template v-else-if="row"><span class="oui-meta cost-cap">{{ t("a11y.costPrefix") }}</span><strong>{{ money(row.totalMinor, currency, locale) }}</strong></template>
        <template v-else><span aria-hidden="true">{{ UNKNOWN }}</span><span class="oui-sr">{{ t("a11y.unknown") }}</span></template>
      </p>
      <span v-if="include && partial" class="oui-chip" data-tone="warn">{{ t("price.partial") }}</span>
      <p v-else-if="include && copies > 1" class="oui-meta num">{{ t("plate.costTimes", { n: copies }) }}</p>
      <p v-if="perPiece !== null" class="oui-meta num" data-testid="plate-per-piece">{{ t("plate.perPiece", { amount: money(perPiece, currency, locale) }) }}</p>
    </div>
    <ul v-if="counted.length" class="plist" :aria-label="t('parts.title')" data-testid="plate-parts">
      <li v-for="p in counted" :key="p.key"><span class="pn" :title="p.name">{{ p.name }}</span><span class="num oui-strong">{{ t("qty.pieces", { n: p.pieces }) }}</span></li>
    </ul>
    <p v-if="mixed" class="oui-meta mixed" data-testid="plate-mixed"><OuiIcon :icon="I.info" :size="14" /><span>{{ mixed }}</span></p>
    <div v-if="open" :id="id" ref="list" class="rows">
      <MaterialRow v-for="m in matches" :key="m.slot.n" :match="m" />
    </div>
    <!-- it says nothing the card does not say in words: a screen reader skips it -->
    <div v-if="pictured" class="picture" aria-hidden="true" data-testid="plate-picture"><img v-if="picture" :src="picture" alt=""></div>
  </article>
</template>

<style scoped>
/* One plate is one row of the Plates panel: what it is, its filaments, the pieces to type if any, what it costs. */
.card { display: grid; grid-template-columns: auto auto minmax(180px, 1fr) auto auto minmax(84px, auto); grid-template-areas: "inc thumb main chips copies side"; /* long filament chips wrap before the name does */
  align-items: center; gap: var(--oui-s2) var(--oui-s3); padding: var(--oui-s3) var(--oui-s4); }
/* narrower Plates panel: the filaments take a line of their own under the name, so the stepper and the cost keep their column */
@container plates (max-width: 899px) {
  .card { grid-template-columns: auto auto minmax(0, 1fr) auto minmax(84px, auto); grid-template-areas: "inc thumb main copies side" ". . chips chips chips"; }
}
@container plates (max-width: 519px) {
  .card { grid-template-columns: auto auto minmax(0, 1fr) auto; grid-template-areas: "inc thumb main side" ". . chips chips" ". . copies copies"; }
}
/* the picture keeps the right edge, whatever the lines beside it */
.card.pictured { --picture: 104px; position: relative; align-content: center; min-height: calc(var(--picture) + 2 * var(--oui-s3)); padding-inline-end: calc(var(--picture) + 2 * var(--oui-s4)); }
.picture { position: absolute; inset-block-start: var(--oui-s3); inset-inline-end: var(--oui-s4); width: var(--picture); height: var(--picture); padding: 3px; background: var(--oui-inset); border: 1px solid var(--oui-border); border-radius: var(--oui-radius-lg); }
.picture img { display: block; width: 100%; height: 100%; }
.card.off .picture { opacity: 0.45; }
@container plates (max-width: 519px) {
  .card.pictured { --picture: 72px; }
}
.inc { grid-area: inc; }
.thumb { grid-area: thumb; }
.main { grid-area: main; }
.chips { grid-area: chips; }
.copies { grid-area: copies; }
.side { grid-area: side; }
/* What goes under the card's first lines takes the next free rows, in this order: an area of its own would leave its gap on cards without it. */
.plist { grid-column: 3 / -1; display: grid; grid-template-columns: minmax(0, max-content) minmax(max-content, 1fr); gap: 2px var(--oui-s5); margin: 0; padding: var(--oui-s2) var(--oui-s3); list-style: none; background: var(--oui-inset); border-radius: var(--oui-radius); }
.plist li { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: baseline; }
.pn { min-width: 0; overflow-wrap: anywhere; }
.mixed { grid-column: 3 / -1; display: flex; gap: 6px; white-space: normal; }
.mixed > :first-child { flex: none; margin-top: 2px; }
.what { white-space: normal; overflow-wrap: anywhere; }
.rows { grid-column: 1 / -1; }
.thumb { border-radius: var(--oui-radius-lg); }
.main { display: grid; gap: 1px; min-width: 0; }
.head { display: flex; flex-wrap: wrap; align-items: center; gap: 2px var(--oui-s2); min-width: 0; }
.edit-manual { gap: 4px; }
.head h3 { min-width: 0; max-width: 100%; }
.meta { min-width: 0; }
.chips { display: flex; flex-wrap: wrap; gap: 0 var(--oui-s2); min-width: 0; }
.copies { display: flex; align-items: center; gap: var(--oui-s1); }
.cost-cap { display: block; font-size: var(--oui-text-xs); }
.side { display: grid; justify-items: end; gap: 2px; text-align: end; }
.warn-icon { display: inline-flex; vertical-align: -2px; margin-inline-end: 4px; color: var(--oui-danger); }
.card.off .cost strong { font-weight: 400; }
.rows { padding: 0 var(--oui-s3); background: var(--oui-inset); border-radius: var(--oui-radius); }
</style>
