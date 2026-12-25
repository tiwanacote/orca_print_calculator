<script setup lang="ts">
// Settings › Quote sheet › Design: every design as a small sheet of the shop's own, one of them in use. Upload adds one, download gives
// the file to edit. The texts a design asks for ({{field:…}}) follow, for the one in use.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import RadioButton from "@orca-plugins/ui-foundation/src/ui/RadioButton.vue";
import { computed, onMounted, ref, watch } from "vue";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { t } from "../../i18n";
import type { SheetModel } from "../../quoteExport";
import { sendFile } from "../../quoteFlow";
import { addDesign, deleteDesign, designFile, designName, fieldsOf, noTaxText, renameDesign, useDesign } from "../../state/designs";
import { FIELD_TEXT_MAX } from "../../template/engine";
import { fieldText } from "../../template/view";
import { BUILTIN, CLASSIC, designOf, isBuiltin, loadTemplates, ownTemplates, templateHtml } from "../../state/templates";
import { TEMPLATE_NAME_MAX } from "../../state/sheet";
import { patchSettings, store } from "../../state/store";
import QuoteSheet from "../quotes/QuoteSheet.vue";
import TemplateSheet from "../quotes/TemplateSheet.vue";
import TextField from "./TextField.vue";

const props = defineProps<{ sample: SheetModel }>();
const ids = computed(() => [...Object.keys(BUILTIN), ...ownTemplates().map((x) => x.id)]);
const current = computed(() => designOf());
// what the list marks: the design asked for, also while it cannot be read (the line below says which one stands in)
const picked = computed(() => { const id = store.settings.sheet.templateId; return id && ids.value.includes(id) ? id : CLASSIC; });
const own = computed(() => ownTemplates().find((x) => x.id === picked.value));
const noTax = computed(() => noTaxText(props.sample, current.value.html));
const fields = computed(() => fieldsOf(current.value.id));
const setField = (name: string, text: string): void => patchSettings((s) => ({ sheet: { ...s.sheet, fields: { ...s.sheet.fields, [name]: text } } }));
onMounted(loadTemplates);
watch(() => store.settings.sheet.templates, loadTemplates); // another window added one

const file = ref<HTMLInputElement | null>(null);
const busy = ref(false);
async function onPick(e: Event): Promise<void> {
  const el = e.target as HTMLInputElement;
  const f = el.files?.[0];
  el.value = "";
  if (!f) return;
  busy.value = true;
  try { await addDesign(f); } finally { busy.value = false; }
}
function download(): void {
  const out = designFile(picked.value);
  if (out) void sendFile(out);
}
</script>

<template>
  <fieldset class="tg">
    <legend class="sm oui-muted">{{ t("design.title") }}</legend>
    <p class="sm oui-muted">{{ t("design.help") }}</p>
    <div class="tg-list" role="radiogroup" :aria-label="t('design.title')">
      <label v-for="id in ids" :key="id" class="tg-card" :class="{ on: id === picked }" :data-design="id">
        <span class="tg-thumb" aria-hidden="true"><span class="tg-page">
          <QuoteSheet v-if="id === CLASSIC" :model="sample" />
          <TemplateSheet v-else-if="templateHtml(id)" :model="sample" :html="templateHtml(id)!" />
        </span></span>
        <span class="tg-name sm"><RadioButton name="sheet-design" :value="id" :model-value="picked" @update:model-value="useDesign(id)" /><span>{{ designName(id) }}</span></span>
      </label>
    </div>
    <p v-if="current.lost" class="sm gap" role="status">{{ t("design.lost", { name: designName(current.id) }) }}</p>
    <p v-if="noTax" class="sm gap" role="status" data-no-tax>{{ noTax }}</p>
    <div class="row tg-actions">
      <Button severity="secondary" type="button" :aria-busy="busy ? 'true' : undefined" @click="file?.click()"><OuiIcon :icon="I.upload" /><span>{{ t("design.upload") }}</span></Button>
      <Button text type="button" :disabled="!isBuiltin(picked) && !templateHtml(picked)" @click="download"><OuiIcon :icon="I.download" /><span>{{ t("design.download") }}</span></Button>
      <Button v-if="own" text type="button" @click="deleteDesign(own)"><OuiIcon :icon="I.trash" /><span>{{ t("design.remove") }}</span></Button>
      <input ref="file" type="file" accept=".html,.htm,text/html" class="hidden" tabindex="-1" aria-hidden="true" data-testid="design-file" @change="onPick">
    </div>
    <TextField v-if="own" :key="own.id" class="tg-own" :model-value="own.name" :label="t('design.name')" :maxlength="TEMPLATE_NAME_MAX" @update:model-value="(v) => renameDesign(own!.id, v)" />
    <div v-if="fields.length" class="tg-fields">
      <p class="sm"><strong>{{ t("design.fields") }}</strong> <span class="oui-muted">{{ t("design.fieldsHelp") }}</span></p>
      <TextField v-for="f in fields" :key="f.name" :model-value="fieldText(store.settings.sheet.fields, f)" :label="f.name" :maxlength="FIELD_TEXT_MAX" multiline :rows="1" @update:model-value="(v) => setField(f.name, v)" />
    </div>
  </fieldset>
</template>

<style scoped>
.hidden { display: none; }
.tg { border: 0; margin: 0 0 20px; padding: 0; min-width: 0; }
.tg > legend { padding: 0; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.04em; }
.tg > * + * { margin-top: 12px; }
.tg-list { display: grid; grid-template-columns: repeat(auto-fill, 140px); gap: var(--oui-s3); }
.tg-card { display: block; min-width: 0; padding: 8px; border: 1px solid var(--oui-border); border-radius: var(--oui-radius-lg); cursor: pointer; }
.tg-card:hover { border-color: var(--oui-primary-mark); }
.tg-card.on { border-color: var(--oui-primary-mark); box-shadow: 0 0 0 1px var(--oui-primary-mark); }
/* a page seen from afar: the real sheet, 720 px wide, drawn at a sixth of its size, which is what a 140 px card has room for */
.tg-thumb { display: block; height: 160px; overflow: hidden; background: #FFFFFF; border: 1px solid var(--oui-border); border-radius: var(--oui-radius); pointer-events: none; }
.tg-page { display: block; width: 720px; transform: scale(0.16667); transform-origin: 0 0; }
[dir="rtl"] .tg-page { transform-origin: 100% 0; }
.tg-page :deep(.quote-sheet) { width: 720px; max-width: none; border: 0; }
.tg-name { display: flex; align-items: center; gap: 8px; margin-top: 8px; min-width: 0; }
.tg-name > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tg-actions { flex-wrap: wrap; }
.tg-own { max-width: 320px; }
.tg-fields > * + * { margin-top: 8px; }
</style>
