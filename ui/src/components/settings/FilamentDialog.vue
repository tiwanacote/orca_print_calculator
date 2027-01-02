<script setup lang="ts">
// Add or edit a filament: material, brand and commercial name, each picked from a list or typed, its color and what a kg costs
// (docs/ux.md §5.3). The same window serves the shop's list and the calculator, where it changes this quote and, if asked, the list.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Checkbox from "@orca-plugins/ui-foundation/src/ui/Checkbox.vue";
import ColorPicker from "@orca-plugins/ui-foundation/src/ui/ColorPicker.vue";
import Dialog from "@orca-plugins/ui-foundation/src/ui/Dialog.vue";
import { computed, reactive, ref, useId, watch } from "vue";
import { colorName } from "../../colorName";
import { t } from "../../i18n";
import { money } from "../../format";
import { putFilament, putInList } from "../../state/filamentActions";
import { filamentLabel, filamentOptions, namedLike, sameProduct } from "../../state/filaments";
import { invalidFields } from "../../state/invalid";
import { canApplySettings, currency, derived, digits, liveCurrency, liveDigits, locale, store } from "../../state/store";
import type { Filament } from "../../state/types";
import { useDialogFocus } from "../base/dialogFocus";
import MoneyField from "../base/MoneyField.vue";
import SelectField from "../costs/SelectField.vue";
import { filamentEdit } from "./filamentOps";
import { UNIT } from "./units";

const TEXT_MAX = 60;
const f = reactive<Filament>({ key: "", material: "", brand: "", name: "", color: null, minor: null });
const ticked = ref<boolean | null>(null); // "Save in my list" as the user left it; null = not touched
const tried = ref(false);
/** What the list last filled in, so picking another name replaces it and a value the user typed stays. */
let filled: Pick<Filament, "color" | "minor"> = { color: null, minor: null };

const inQuote = computed(() => !!filamentEdit.value?.slots);
const list = computed(() => store.settings.filaments);
const options = computed(() => filamentOptions(list.value, f));
const asOptions = (xs: readonly string[]) => xs.map((value) => ({ value, label: value }));
const unit = computed(() => (inQuote.value ? { currency: currency.value, digits: digits.value } : { currency: liveCurrency.value, digits: liveDigits.value }));
const general = computed(() => (inQuote.value ? derived.value.defaults : store.settings.defaults).filamentPerKgMinor);
/** The row of the list these fields name, when it is not the one being edited. */
const twin = computed(() => list.value.find((x) => x.key !== f.key && sameProduct(x, f)));
// An amount in another currency than the shop's cannot join its list.
const canList = computed(() => inQuote.value && canApplySettings.value);
const toList = computed(() => canList.value && (ticked.value ?? (!!filamentEdit.value?.isNew && !twin.value)));

const focus = useDialogFocus();
watch(filamentEdit, (now) => {
  if (!now) return;
  focus.capture();
  Object.assign(f, now.start);
  filled = { color: now.start.color, minor: now.start.minor };
  ticked.value = null;
  tried.value = false;
}, { flush: "sync", immediate: true });

const set = (k: "material" | "brand" | "name", v: string): void => {
  f[k] = v.slice(0, TEXT_MAX);
  const x = k === "name" && (!inQuote.value || canList.value) ? namedLike(list.value, f) : undefined;
  if (!x) return;
  Object.assign(f, { material: f.material || x.material, brand: f.brand || x.brand });
  if (f.color === filled.color) f.color = x.color;
  if (f.minor === filled.minor) f.minor = x.minor;
  filled = { color: x.color, minor: x.minor };
};
const error = computed(() => (Object.keys(invalidFields).some((k) => k.startsWith("fd-")) ? "manual.fixFields"
  : !filamentLabel(f) ? "filament.needSome" : !inQuote.value && twin.value ? "filament.duplicate" : ""));
function save(): void {
  tried.value = true;
  if (error.value) return;
  // in a quote, naming one the list already has is choosing that one
  const value: Filament = { key: twin.value && canList.value ? twin.value.key : f.key, material: f.material.trim(), brand: f.brand.trim(), name: f.name.trim(), color: f.color, minor: f.minor || null };
  if (filamentEdit.value?.slots) putFilament(value, toList.value, filamentEdit.value.slots);
  else putInList(value);
  close();
}
const close = (): void => { filamentEdit.value = null; };
const cid = `fd-${useId()}`;
</script>

<template>
  <Dialog
    :visible="!!filamentEdit" modal :draggable="false" :header="filamentEdit?.isNew === false ? t('channel.edit', { name: filamentLabel(filamentEdit.start) }) : t('filament.add')" class="filament-dialog app-chrome"
    @update:visible="(v: boolean) => { if (!v) close(); }" @after-hide="focus.restore()"
  >
    <div class="fd">
      <div class="fd-row">
        <SelectField editable :model-value="f.material" :label="t('manual.material')" :options="asOptions(options.materials)" data-testid="filament-material" @update:model-value="(v) => set('material', v)" />
        <SelectField editable :model-value="f.brand" :label="t('filament.brand')" :options="asOptions(options.brands)" data-testid="filament-brand" @update:model-value="(v) => set('brand', v)" />
      </div>
      <SelectField editable :model-value="f.name" :label="t('filament.name')" :options="asOptions(options.names)" :helper="t('filament.nameHelp')" data-testid="filament-name" @update:model-value="(v) => set('name', v)" />
      <div class="fd-color">
        <span class="sm oui-muted">{{ t("sheet.color") }}</span>
        <template v-if="f.color">
          <ColorPicker format="hex" :model-value="f.color.slice(1)" :pt="{ preview: { 'aria-label': t('sheet.color') } }" data-testid="filament-color" @update:model-value="(v) => (f.color = `#${String(v).replace('#', '')}`)" />
          <span class="sm">{{ colorName(f.color) }}</span>
          <Button text severity="secondary" size="small" type="button" @click="f.color = null">{{ t("common.remove") }}</Button>
        </template>
        <Button v-else text severity="secondary" size="small" type="button" data-testid="filament-color-add" @click="f.color = '#ffffff'">{{ t("manual.colorAdd") }}</Button>
      </div>
      <MoneyField
        id="fd-price" v-model="f.minor" :label="t('manual.price')" :unit="UNIT.kg" :digits="unit.digits" :currency="unit.currency" :step="10 ** unit.digits" nullable width="md"
        :helper="general ? t('filament.priceHelpAmount', { amount: `${money(general, unit.currency, locale)}/kg` }) : t('manual.priceHelp')" data-testid="filament-price"
      />
      <div v-if="canList" class="fd-list">
        <Checkbox binary :input-id="cid" :model-value="toList" data-testid="filament-to-list" :aria-describedby="`${cid}-d`" @update:model-value="(v: boolean) => (ticked = v)" />
        <span><label :for="cid">{{ t("filament.toList") }}</label><span :id="`${cid}-d`" class="sm oui-muted fd-note">{{ t(toList ? "filament.toListHelp" : "filament.quoteOnlyHelp") }}</span></span>
      </div>
      <p v-if="tried && error" class="sm fd-error" role="alert" data-testid="filament-error">{{ t(error) }}</p>
    </div>
    <template #footer>
      <Button text severity="secondary" type="button" @click="close">{{ t("manual.cancel") }}</Button>
      <Button type="button" data-testid="filament-save" @click="save">{{ t(filamentEdit?.isNew === false ? "manual.save" : "filament.add") }}</Button>
    </template>
  </Dialog>
</template>

<style>
.oui-dialog.filament-dialog { width: min(480px, calc(100vw - 32px)); max-height: calc(100vh - 64px); }
.filament-dialog .fd { display: grid; gap: var(--oui-s3); }
.filament-dialog .fd-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: var(--oui-s3); }
.filament-dialog .fd-color { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oui-s2); min-height: 32px; }
.filament-dialog .fd-list { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--oui-s2); align-items: start; }
.filament-dialog .fd-note { display: block; }
.filament-dialog .fd-error { margin: 0; color: var(--oui-danger); }
</style>
