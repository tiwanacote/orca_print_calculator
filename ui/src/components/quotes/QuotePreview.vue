<script setup lang="ts">
// In-tab quote preview, a sub-state of Calculator (docs/ux.md §5.3). Only the sheet prints (theme.css hides .app-chrome).
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { elOf } from "../base/el";
import { OuiBanner, OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { lead } from "../base/lead";
import Segmented from "../base/Segmented.vue";
import { t } from "../../i18n";
import type { MessageKey } from "../../i18n/messages";
import { exportBlock, exportQuote, plainSheet, savedExportBlock, sheetFor } from "../../quoteFlow";
import { buildSheetModel } from "../../quoteExport";
import { designName, noTaxText } from "../../state/designs";
import { stable } from "../../state/dirty";
import { saveDetails } from "../../state/quotes";
import { cleanDetails } from "../../state/sheet";
import { assetsReady, designOf, loadAssets } from "../../state/templates";
import { sheetPainted } from "../../template/mount";
import { closePreview, currency, derived, patchSettings, plateOrigin, store } from "../../state/store";
import type { QuoteDetails, SavedQuote, SheetDetails } from "../../state/types";
import { gotoSettings } from "../costs/shared";
import QuoteDetailsPanel from "./QuoteDetailsPanel.vue";
import QuoteSheet from "./QuoteSheet.vue";
import TemplateSheet from "./TemplateSheet.vue";

const mode = computed({
  get: () => store.settings.ui.sheetMode,
  set: (v) => patchSettings((s) => ({ ui: { ...s.ui, sheetMode: v } })),
});
/** A quote by items has one sheet: a row for each product or loose part. */
const byItems = computed(() => (saved.value ? saved.value.input.mode : derived.value.quoteInput.mode) === "items");
const now = new Date().toISOString();
const saved = computed(() => store.previewQuote);
const sheetFields = Object.entries({
  payment: "sheet.payment", validityDays: "sheet.validityPeriod", shopName: "sheet.shopName", taxId: "sheet.taxId",
  phone: "sheet.phone", email: "sheet.email", website: "sheet.website", address: "sheet.address",
  footer: "sheet.footer", accent: "sheet.accent",
} satisfies Record<Exclude<keyof SheetDetails, "fields">, MessageKey>);
const sheetOrigin = computed(() => {
  if (!saved.value) return null;
  // Match the spread in sheetFor: even an empty string or zero overrides the current setting.
  const keys = Object.keys(saved.value.sheet ?? {});
  const missing = sheetFields.filter(([key]) => !keys.includes(key));
  const hint = missing.length === sheetFields.length ? "sheet.noSheetHint"
    : missing.length ? "sheet.partialHint" : "sheet.frozenHint";
  const current = missing.map(([, label]) => t(label));
  if (!keys.includes("logo")) current.push(t("sheet.logo"));
  if (!keys.includes("showMade")) current.push(t("sheet.appCredit"));
  current.push(t("header.language"), ...(byItems.value ? [] : [t("sheet.detailLevel")]));
  return { hint: t(hint), current: current.join(" · ") };
});
// This quote's own sheet edits, as typed. They belong to the saved quote on screen and are written to it alone (saveDetails).
const shown = shallowRef<SavedQuote | null>(null);
const edits = shallowRef<QuoteDetails>({});
const edited = computed(() => !!shown.value && stable(cleanDetails(edits.value)) !== stable(cleanDetails(shown.value.details)));
watch(saved, (q) => {
  if (!q) return; // closing: what was typed is still saved below
  if (shown.value?.id !== q.id) { // the same quote again is our own write, or its failure
    void keep();
    edits.value = cleanDetails(q.details);
  }
  shown.value = q;
}, { immediate: true });
const design = computed(() => designOf(saved.value ? edits.value : undefined));
const ready = computed(() => assetsReady(edits.value));
watch(ready, (ok) => { if (!ok) void loadAssets(edits.value); }, { immediate: true });
const model = computed(() => {
  if (saved.value) return sheetFor(saved.value, mode.value === "itemized", edits.value);
  const d = derived.value;
  const sel = d.selected;
  if (!d.result.ok || !sel || !sel.ok) return null;
  return buildSheetModel({
    no: null, dateIso: now, title: store.draft.title,
    customer: store.draft.customer, note: store.draft.note, currency: currency.value, // the draft's currency: the saved quote's while frozen, today's after Use current slice
    plates: d.quoteInput.plates, quantity: store.draft.quantity, result: d.result, selected: sel, tax: d.quoteInput.tax,
    sheet: store.settings.sheet, itemized: mode.value === "itemized",
  });
});
const noTax = computed(() => (model.value ? noTaxText(model.value, design.value.html) : ""));
// Same barrier as the Print and CSV buttons: an incomplete quote never reaches a sheet, a file or a printer.
const block = computed(() => saved.value ? savedExportBlock(saved.value) : exportBlock());
const stale = computed(() => !store.draft.frozenPlates && store.plates.some((p) => p.stale));
const imported = computed(() => plateOrigin.value === "import");
const staleKey = computed(() => store.plates.filter((p) => p.stale).map((p) => p.index).join(","));
const importKey = computed(() => store.plates.find((p) => p.source === "file")?.fileName ?? "");
const back = ref<HTMLElement | null>(null);
const plain = computed(() => (saved.value ? sheetFor(saved.value, mode.value === "itemized", {}) : null));
const working = ref(false);
/** The quote with its edits on disk, or null when they could not be saved (a toast has said why). */
async function keep(): Promise<SavedQuote | null> {
  const q = shown.value;
  if (!q || !edited.value) return q;
  const now = await saveDetails(q, edits.value);
  if (now && shown.value === q) shown.value = now;
  return now;
}
async function printNow(): Promise<void> {
  if (!model.value || block.value || !ready.value || working.value) return;
  if (!edited.value && plainSheet(edits.value)) { window.print(); return; }
  working.value = true;
  try {
    if (saved.value && !await keep()) return;
    await sheetPainted();
    if (store.preview && model.value && !block.value) window.print();
  } finally { working.value = false; }
}
async function saveFile(): Promise<void> {
  if (working.value) return;
  working.value = true;
  try {
    const q = saved.value ? await keep() : null;
    if (q || !saved.value) await exportQuote("html", q);
  } finally { working.value = false; }
}
const close = closePreview;
const editDetails = (): void => { close(); gotoSettings("settings-sheet"); };
function onKey(e: KeyboardEvent): void { if (e.key === "Escape") close(); }
onMounted(() => { back.value?.focus(); document.addEventListener("keydown", onKey); });
onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKey);
  if (!working.value) void keep(); // Back, another tab, another quote: what was typed goes with the quote
});
</script>

<template>
  <main class="preview" :aria-label="t('quote.print')">
    <div class="toolbar app-chrome">
      <Button :ref="(c) => (back = elOf(c))" text type="button" @click="close"><OuiIcon :icon="I.chevronLeft" /><span>{{ t("sheet.back") }}</span></Button>
      <Segmented v-if="!byItems" v-model="mode" small :label="t('quote.print')" :options="[{ value: 'itemized', label: t('sheet.itemized') }, { value: 'summary', label: t('sheet.summary') }]" />
      <span class="grow" />
      <Button text type="button" @click="editDetails"><OuiIcon :icon="I.edit" /><span>{{ t("sheet.editDetails") }}</span></Button>
      <template v-if="!block">
        <Button severity="secondary" type="button" :disabled="working" @click="saveFile"><OuiIcon :icon="I.download" /><span>{{ t("sheet.saveHtml") }}</span></Button>
        <Button type="button" :disabled="!ready || working" :aria-busy="!ready || working ? 'true' : undefined" @click="printNow"><OuiIcon :icon="I.file" /><span>{{ t("sheet.printPdf") }}</span></Button>
      </template>
    </div>
    <p v-if="sheetOrigin" class="warn app-chrome sm oui-muted" role="note">
      {{ sheetOrigin.hint }} {{ t("sheet.fromSettings") }}<br>
      <strong>{{ sheetOrigin.current }}</strong>
    </p>
    <OuiBanner :show="stale" class="warn app-chrome" tone="warn" dismissible :dismiss-key="`preview-stale:${staleKey}`" :close-label="t('common.close')" :title="lead(t('sheet.staleWarning'))[0]">{{ lead(t("sheet.staleWarning"))[1] }}</OuiBanner>
    <OuiBanner :show="imported" class="warn app-chrome" tone="info" dismissible :dismiss-key="`preview-imported:${importKey}`" :close-label="t('common.close')" :title="lead(t('sheet.importedWarning'))[0]">{{ lead(t("sheet.importedWarning"))[1] }}</OuiBanner>
    <p v-if="design.lost" class="warn app-chrome sm gap" role="status">{{ t("design.lost", { name: designName(design.id) }) }}</p>
    <p v-if="noTax && !block" class="warn app-chrome sm gap" role="status" data-no-tax>{{ noTax }}</p>
    <div v-if="model && !block" class="desk">
      <QuoteDetailsPanel v-if="saved && plain" v-model="edits" class="app-chrome side" :quote="saved" :plain="plain" @keydown.esc.stop />
      <QuoteSheet v-if="design.html === null" :model="model" />
      <TemplateSheet v-else :model="model" :html="design.html" paper />
    </div>
    <p v-else class="oui-muted sm app-chrome none" role="status">{{ t(block || "quote.blockedNoPrice") }}</p>
  </main>
</template>

<style scoped>
.preview { min-height: calc(100vh - 52px); background: var(--oui-background); padding-bottom: 32px; }
.toolbar { display: flex; align-items: center; flex-wrap: wrap; min-height: 44px; padding: 6px 12px; background: var(--oui-surface); border-bottom: 1px solid var(--oui-border); margin-bottom: 16px; }
.toolbar > * + * { margin-left: 8px; }
.grow { flex: 1; }
.warn { width: 720px; max-width: calc(100% - 24px); margin: 0 auto 12px; }
.none { text-align: center; padding: 24px; }
.desk { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--oui-s4); padding: 0 12px; }
/* one column: the panel comes first and scrolls inside, so the sheet it changes stays in sight below it */
.side { width: 720px; max-width: 100%; max-height: 44vh; margin: 0 auto; overflow-y: auto; }
/* two columns when both fit: beside the sheet, in view while a long one scrolls */
@media (min-width: 1100px) {
  .desk { grid-template-columns: minmax(0, 720px) 320px; justify-content: center; align-items: start; }
  .desk > .quote-sheet { grid-column: 1; grid-row: 1; }
  .side { grid-column: 2; grid-row: 1; position: sticky; top: 64px; width: auto; max-height: calc(100vh - 80px); margin: 0; }
}
@media print { .desk { display: block; padding: 0; } }
</style>

<style>
@media print {
  @page { margin: 16mm; }
  html, body { background: #FFFFFF !important; height: auto !important; overflow: visible !important; }
  .preview { background: none !important; min-height: 0 !important; padding: 0 !important; }
}
</style>
