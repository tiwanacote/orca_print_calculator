<script setup lang="ts">
// Add or edit a manual entry: name, material and color, filament weight and print time (hours and minutes), the pieces both are for
// and an optional price per kg, or a filament of the shop's list, which says the last three. Saving puts it in the plates; the quote prices it like a sliced plate. Focus goes back to the
// control that opened it.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import ColorPicker from "@orca-plugins/ui-foundation/src/ui/ColorPicker.vue";
import Dialog from "@orca-plugins/ui-foundation/src/ui/Dialog.vue";
import { computed, ref, watch } from "vue";
import { colorName } from "../../colorName";
import { t } from "../../i18n";
import { quoteFilaments } from "../../state/filamentActions";
import { MAX_PIECES } from "../../state/items";
import { closeManualEntry, dropManual, entryOf, manualDialog, manualEntryError, MAX_GRAMS, MAX_HOURS, MAX_NAME, manualPlate, putManual } from "../../state/manual";
import { invalidFields } from "../../state/invalid";
import { currency, derived, digits, pricingHost, pricingSettings, setPlateControl, store } from "../../state/store";
import { listPrinters, platePrinter } from "../../state/printers";
import SelectField from "../costs/SelectField.vue";
import MoneyField from "../base/MoneyField.vue";
import NumberField from "../base/NumberField.vue";
import { useDialogFocus } from "../base/dialogFocus";
import TextField from "../settings/TextField.vue";
import { filamentText } from "./slots";

const plates = computed(() => store.draft.frozenPlates ?? store.plates);
const editing = computed(() => (manualDialog.index === null ? null : plates.value.find((p) => p.index === manualDialog.index) ?? null));
const name = ref("");
const material = ref("");
const tenths = ref<number | null>(null); // grams × 10
const hours = ref<number | null>(null);
const minutes = ref<number | null>(null);
const price = ref<number | null>(null);
const color = ref<string | null>(null); // "#rrggbb"
const pieces = ref(1);
/** The key of the filament it is printed with; "" = its own material, color and price are typed here. */
const filament = ref("");
const filaments = computed(() => [{ value: "", label: t("manual.filamentNone") }, ...quoteFilaments.value.map((f) => ({ value: f.key, label: filamentText(f) }))]);
const tried = ref(false);
/** The printer it was, or will be, made on: a key of the shop's list; "" while that is not known. An open saved quote keeps its own. */
const printer = ref("");
const shop = computed(() => ({ settings: pricingSettings.value, host: pricingHost.value, currency: currency.value }));
const listed = computed(() => (store.draft.frozenInput || store.draft.byPlates ? [] : listPrinters(shop.value)));
const printers = computed(() => [
  ...listed.value.map((p) => ({ value: p.id!, label: p.name })),
  ...(listed.value.some((p) => p.id === printer.value) ? [] : [{ value: "", label: pricingHost.value.printerModel ?? t("header.noPrinter") }]),
]);

const NEW = manualPlate(0, { name: "", grams: 0, seconds: 0, material: "", priceMinor: null, color: null, pieces: 1 }, "");
const focus = useDialogFocus();
watch(() => manualDialog.open, (open) => {
  if (!open) return;
  focus.capture();
  const e = editing.value ? entryOf(editing.value, currency.value) : null;
  name.value = e?.name ?? "";
  material.value = e?.material ?? "";
  tenths.value = e && e.grams > 0 ? Math.round(e.grams * 10) : null;
  hours.value = e && e.seconds > 0 ? Math.floor(e.seconds / 3600) : null;
  minutes.value = e && e.seconds > 0 ? Math.round((e.seconds % 3600) / 60) : null;
  price.value = e?.priceMinor ?? null;
  color.value = e?.color ?? null;
  pieces.value = e?.pieces ?? 1;
  filament.value = quoteFilaments.value.some((f) => f.key === e?.filament?.key) ? e!.filament!.key : "";
  printer.value = (editing.value ? derived.value.printers[editing.value.index]?.id : platePrinter(shop.value, NEW).id) ?? "";
  tried.value = false;
}, { flush: "sync" });

const entry = computed(() => ({
  name: name.value, material: material.value, grams: (tenths.value ?? 0) / 10,
  seconds: (hours.value ?? 0) * 3600 + (minutes.value ?? 0) * 60, priceMinor: price.value && price.value > 0 ? price.value : null,
  color: color.value, pieces: pieces.value, filament: quoteFilaments.value.find((f) => f.key === filament.value) ?? null,
}));
// A field still showing unreadable text keeps its last value: nothing is saved until it reads.
const error = computed(() => (Object.keys(invalidFields).some((k) => k.startsWith("me-")) ? "manual.fixFields" : manualEntryError(entry.value)));

function save(): void {
  tried.value = true;
  if (error.value) return;
  const index = putManual(store, entry.value, editing.value ? manualDialog.index : null, currency.value, { general: derived.value.defaults.filamentPerKgMinor, digits: digits.value });
  if (printer.value && listed.value.length) setPlateControl(index, { printer: { id: printer.value, slice: "" } }); // it stays, whatever OrcaSlicer selects next
  closeManualEntry();
}
function remove(): void {
  if (manualDialog.index !== null) dropManual(store, manualDialog.index);
  closeManualEntry();
}
const onVisible = (v: boolean): void => { if (!v) closeManualEntry(); };
</script>

<template>
  <Dialog
    :visible="manualDialog.open" modal :draggable="false" :header="t(editing ? 'manual.titleEdit' : 'manual.titleAdd')" class="manual-entry app-chrome"
    @update:visible="onVisible" @after-hide="focus.restore()"
  >
    <div class="me-form">
      <p class="oui-muted me-intro">{{ t("manual.intro") }}</p>
      <TextField v-model="name" :label="t('manual.name')" :maxlength="MAX_NAME" data-testid="manual-name" />
      <SelectField v-if="filaments.length > 1" v-model="filament" :label="t('line.filament')" :options="filaments" data-testid="manual-filament" />
      <div class="me-row">
        <NumberField v-model="tenths" :label="t('manual.grams')" unit="g" :scale="10" :step="10" :max="MAX_GRAMS * 10" nullable width="md" id="me-grams" data-testid="manual-grams" />
        <TextField v-if="!filament" v-model="material" :label="t('manual.material')" :maxlength="40" width="md" :helper="t('manual.materialHelp')" />
      </div>
      <div v-if="!filament" class="me-color">
        <span class="sm oui-muted">{{ t("sheet.color") }}</span>
        <template v-if="color">
          <ColorPicker format="hex" :model-value="color.slice(1)" :pt="{ preview: { 'aria-label': t('sheet.color') } }" data-testid="manual-color" @update:model-value="(v) => (color = `#${String(v).replace('#', '')}`)" />
          <span class="sm">{{ colorName(color) }}</span>
          <Button text severity="secondary" size="small" type="button" @click="color = null">{{ t("common.remove") }}</Button>
        </template>
        <Button v-else text severity="secondary" size="small" type="button" data-testid="manual-color-add" @click="color = '#ffffff'">{{ t("manual.colorAdd") }}</Button>
      </div>
      <fieldset class="me-time">
        <legend class="sm oui-muted">{{ t("manual.time") }}</legend>
        <div class="me-row">
          <NumberField v-model="hours" :label="t('manual.hours')" unit="h" :scale="1" :step="1" :max="MAX_HOURS" nullable width="sm" id="me-hours" data-testid="manual-hours" />
          <NumberField v-model="minutes" :label="t('manual.minutes')" unit="min" :scale="1" :step="5" :max="59" nullable width="sm" id="me-minutes" data-testid="manual-minutes" />
        </div>
      </fieldset>
      <SelectField v-if="listed.length" v-model="printer" :label="t('printers.one')" :options="printers" data-testid="manual-printer" />
      <NumberField :model-value="pieces" :label="t('parts.piecesShort')" :scale="1" :step="1" :min="1" :max="MAX_PIECES" width="sm" :helper="t('manual.piecesHelp')" required id="me-pieces" data-testid="manual-pieces" @update:model-value="(v) => (pieces = v ?? 1)" />
      <MoneyField v-if="!filament" v-model="price" :label="t('manual.price')" unit="/kg" :digits="digits" :currency="currency" :step="10 ** digits" nullable width="md" :helper="t('manual.priceHelp')" id="me-price" data-testid="manual-price" />
      <p v-if="tried && error" class="sm me-error" role="alert" data-testid="manual-error">{{ t(error) }}</p>
    </div>
    <template #footer>
      <Button v-if="editing" text severity="danger" type="button" class="me-remove" data-testid="manual-remove" @click="remove">{{ t("manual.remove") }}</Button>
      <Button text severity="secondary" type="button" @click="closeManualEntry">{{ t("manual.cancel") }}</Button>
      <Button type="button" data-testid="manual-save" @click="save">{{ t(editing ? "manual.save" : "manual.add") }}</Button>
    </template>
  </Dialog>
</template>

<style>
.oui-dialog.manual-entry { width: min(480px, calc(100vw - 32px)); max-height: calc(100vh - 64px); }
.manual-entry .me-form { display: grid; gap: var(--oui-s3); }
.manual-entry .me-intro { margin: 0; }
.manual-entry .me-row { display: flex; flex-wrap: wrap; gap: var(--oui-s3); }
.manual-entry .me-row > * { flex: 1 1 140px; }
.manual-entry .me-color { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oui-s2); min-height: 32px; }
.manual-entry .me-time { border: 0; margin: 0; padding: 0; min-width: 0; }
.manual-entry .me-time legend { padding: 0; margin-bottom: 2px; }
.manual-entry .me-error { margin: 0; color: var(--oui-danger); }
.manual-entry .me-remove { margin-inline-end: auto; }
</style>
