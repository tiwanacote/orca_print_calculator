<script setup lang="ts">
// Beside the preview: what this one quote says on its own sheet. The design it prints with, each row's name, material, color and
// photo, and the texts the design asks for. Edits show on the sheet as they are typed; QuotePreview saves them.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed, ref } from "vue";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { colorName } from "../../colorName";
import { t } from "../../i18n";
import { keepPhoto, PHOTO_TYPES } from "../../photoPick";
import type { SheetModel } from "../../quoteExport";
import { designName, fieldsOf } from "../../state/designs";
import { ROW_TEXT_MAX, shownPhoto } from "../../state/sheet";
import { store } from "../../state/store";
import { BUILTIN, designOf, ownTemplates, photoData, photoLost } from "../../state/templates";
import type { QuoteDetails, RowDetails, SavedQuote } from "../../state/types";
import { FIELD_TEXT_MAX } from "../../template/engine";
import { fieldText } from "../../template/view";
import SelectField from "../costs/SelectField.vue";
import { partIcon } from "../price/itemIcons";
import TextField from "../settings/TextField.vue";

/** `plain`: the sheet without this quote's edits, for the names the rows have on their own. */
const props = defineProps<{ quote: SavedQuote; plain: SheetModel; modelValue: QuoteDetails }>();
const emit = defineEmits<{ "update:modelValue": [value: QuoteDetails] }>();
const patch = (p: Partial<QuoteDetails>): void => emit("update:modelValue", { ...props.modelValue, ...p });

const DEFAULT = ""; // follow the shop's design, whatever it becomes
const designs = computed(() => [
  { value: DEFAULT, label: t("details.designDefault", { name: designName(designOf().id) }) },
  ...[...Object.keys(BUILTIN), ...ownTemplates().map((x) => x.id)].map((id) => ({ value: id, label: designName(id) })),
]);
const design = computed(() => { const id = props.modelValue.templateId; return id && designs.value.some((d) => d.value === id) ? id : DEFAULT; });
const fields = computed(() => fieldsOf(designOf(props.modelValue).id));
const texts = computed(() => ({ ...store.settings.sheet.fields, ...props.quote.sheet?.fields, ...props.modelValue.fields }));

const rowOf = (key: string): RowDetails => props.modelValue.rows?.[key] ?? {};
function setRow(key: string, p: Partial<RowDetails>): void { patch({ rows: { ...props.modelValue.rows, [key]: { ...rowOf(key), ...p } } }); }

/** What the plates say of a row: the distinct materials and colors, by the commercial name when its filament was chosen, of its plate, of the plates its parts come from, or of every plate. */
function sliced(key: string): { material: string; color: string } {
  const included = new Set(props.quote.input.plates.filter((p) => p.include).map((p) => p.index));
  const parts = props.quote.input.items?.find((x) => x.id === key)?.of.map((o) => o.key);
  const slots = props.quote.plates.filter((p) => (parts ? included.has(p.index) && p.parts?.some((x) => parts.includes(x.key)) : key === "all" ? included.has(p.index) : String(p.index) === key)).flatMap((p) => p.slots);
  const join = (xs: string[]): string => [...new Set(xs.filter(Boolean))].join(" + ").slice(0, ROW_TEXT_MAX);
  return { material: join(slots.map((s) => (s.filament?.material || s.material || "").trim())), color: join(slots.map((s) => s.filament?.name.trim() || colorName(s.filament?.color ?? s.color))) };
}
const fillable = computed(() => props.plain.rows.some((r) => {
  const from = sliced(r.key), has = rowOf(r.key);
  return (from.material && !has.material) || (from.color && !has.color);
}));
function fill(): void {
  const rows = { ...props.modelValue.rows };
  for (const { key } of props.plain.rows) {
    const from = sliced(key), has = rowOf(key);
    rows[key] = { ...has, material: has.material || from.material, color: has.color || from.color };
  }
  patch({ rows });
}

const file = ref<HTMLInputElement | null>(null);
const busy = ref<string | null>(null);
let target = "";
function pick(key: string): void { target = key; file.value?.click(); }
async function onPick(e: Event): Promise<void> {
  const el = e.target as HTMLInputElement;
  const f = el.files?.[0], key = target;
  el.value = "";
  if (!f) return;
  busy.value = key;
  const photo = await keepPhoto(f);
  busy.value = null;
  if (photo) setRow(key, { photo, noPhoto: undefined });
}
const pictures = computed(() => new Map(props.plain.rows.map(({ key }) => { const r = rowOf(key), id = shownPhoto(r); return [key, { id, src: id ? photoData(id) : "", /** There is a drawing to go back to. */ drawing: !!r.drawing && id !== r.drawing }] as const; })));
</script>

<template>
  <section class="qd" :aria-label="t('details.title')">
    <h2 class="qd-title">{{ t("details.title") }}</h2>
    <p class="sm oui-muted">{{ t("details.help") }}</p>
    <SelectField :model-value="design" :label="t('design.title')" :options="designs" @update:model-value="(v) => patch({ templateId: v || undefined })" />
    <div v-if="fillable" class="qd-fill">
      <Button severity="secondary" size="small" type="button" data-testid="fill-details" :title="t('details.fillHelp')" @click="fill"><OuiIcon :icon="I.layers" :size="14" /><span>{{ t("details.fill") }}</span></Button>
    </div>
    <fieldset v-for="r in plain.rows" :key="r.key" class="qd-row" :data-row="r.key">
      <legend class="sm">{{ r.label }}</legend>
      <TextField :model-value="rowOf(r.key).label ?? ''" :placeholder="r.label" :label="t('details.label')" :maxlength="ROW_TEXT_MAX" @update:model-value="(v) => setRow(r.key, { label: v })" />
      <div class="qd-pair">
        <TextField :model-value="rowOf(r.key).material ?? ''" :label="t('manual.material')" :maxlength="ROW_TEXT_MAX" @update:model-value="(v) => setRow(r.key, { material: v })" />
        <TextField :model-value="rowOf(r.key).color ?? ''" :label="t('sheet.color')" :maxlength="ROW_TEXT_MAX" @update:model-value="(v) => setRow(r.key, { color: v })" />
      </div>
      <div class="row qd-photo">
        <img v-if="pictures.get(r.key)!.src" class="qd-thumb" :src="pictures.get(r.key)!.src" :alt="t('details.photo')">
        <Button severity="secondary" size="small" type="button" :aria-busy="busy === r.key ? 'true' : undefined" @click="pick(r.key)"><OuiIcon :icon="I.upload" :size="14" /><span>{{ t(pictures.get(r.key)!.id ? "details.photoReplace" : "details.photoAdd") }}</span></Button>
        <Button v-if="pictures.get(r.key)!.drawing" text size="small" type="button" @click="setRow(r.key, { photo: undefined, noPhoto: undefined })"><OuiIcon :icon="partIcon" :size="14" /><span>{{ t("photo.useDrawing") }}</span></Button>
        <Button v-else-if="pictures.get(r.key)!.id" text size="small" type="button" @click="setRow(r.key, rowOf(r.key).photo ? { photo: undefined } : { noPhoto: true })"><OuiIcon :icon="I.trash" :size="14" /><span>{{ t("details.photoRemove") }}</span></Button>
      </div>
      <p v-if="pictures.get(r.key)!.id && photoLost(pictures.get(r.key)!.id!)" class="sm gap" role="status">{{ t("details.photoLost") }}</p>
    </fieldset>
    <fieldset v-if="fields.length" class="qd-row">
      <legend class="sm">{{ t("design.fields") }}</legend>
      <TextField v-for="f in fields" :key="f.name" :model-value="fieldText(texts, f)" :label="f.name" :maxlength="FIELD_TEXT_MAX" multiline :rows="1" @update:model-value="(v) => patch({ fields: { ...modelValue.fields, [f.name]: v } })" />
    </fieldset>
    <input ref="file" type="file" :accept="PHOTO_TYPES" class="hidden" tabindex="-1" aria-hidden="true" data-testid="photo-file" @change="onPick">
  </section>
</template>

<style scoped>
.hidden { display: none; }
.qd { min-width: 0; padding: var(--oui-s4); background: var(--oui-surface); border: 1px solid var(--oui-border); border-radius: var(--oui-radius-lg); }
.qd > * + * { margin-top: 12px; }
.qd-title { font-size: var(--oui-text-lg); font-weight: 650; }
.qd > .qd-title + p { margin-top: 2px; }
.qd-row { min-width: 0; margin-inline: 0; padding: 12px 0 0; border: 0; border-top: 1px solid var(--oui-border); }
.qd-row > legend { float: left; width: 100%; padding: 0; font-weight: 650; overflow-wrap: anywhere; }
.qd-row > legend + * { clear: both; }
.qd-row > * + * { margin-top: 6px; }
.qd-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--oui-s2); }
.qd-photo { flex-wrap: wrap; gap: 8px; padding-top: 4px; }
.qd-photo > * + * { margin-left: 0; }
.qd-thumb { width: 40px; height: 40px; object-fit: cover; border: 1px solid var(--oui-border); border-radius: var(--oui-radius); }
</style>
