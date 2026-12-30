<script setup lang="ts">
// Edit one printer of the workshop: its name, what it costs to run and the OrcaSlicer model that tells its plates
// (docs/ux.md §5.3). Like all of Settings, each change is saved as it is made. Focus goes back to the control that opened it.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Dialog from "@orca-plugins/ui-foundation/src/ui/Dialog.vue";
import { computed, watch } from "vue";
import { t } from "../../i18n";
import { presetFor } from "../../state/markup";
import { COLD_BED_BP_MAX, COLD_BED_MAX, listedPrinter, modelChoices, savedMachine, shownMachine, slicedFor } from "../../state/printers";
import { liveCurrency as currency, liveDigits as digits, store } from "../../state/store";
import type { PrinterProfile } from "../../state/types";
import { useDialogFocus } from "../base/dialogFocus";
import MoneyField from "../base/MoneyField.vue";
import NumberField from "../base/NumberField.vue";
import PercentField from "../base/PercentField.vue";
import SelectField from "../costs/SelectField.vue";
import { patchPrinter } from "../costs/shared";
import { liveShop } from "./printerOps";
import TextField from "./TextField.vue";
import { UNIT } from "./units";

/** The key of the printer being edited; null while closed. */
const id = defineModel<string | null>("printerId", { required: true });
const printer = computed(() => listedPrinter(liveShop(), id.value));
const saved = computed(() => (printer.value ? store.settings.printers[id.value!]! : undefined));
const model = computed(() => saved.value?.model ?? id.value ?? "");
const match = computed(() => printer.value?.match);
const major = computed(() => 10 ** digits.value);
const set = (patch: Partial<PrinterProfile>): void => { if (saved.value) patchPrinter(id.value!, patch); };

/** The printers the user has in OrcaSlicer; another model can be typed. */
const models = computed(() => (id.value === null ? [] : modelChoices(store.settings.printers, id.value, store.host, store.plates.map(slicedFor))
  .map((m) => ({ value: m, label: m, ...(m === store.host.printerModel ? { chip: t("printers.current") } : {}) }))));
/** A new printer nobody named yet goes by its model. */
const setModel = (v: string): void => set({ model: v.slice(0, 120), ...(saved.value?.name === t("printers.newName") ? { name: "" } : {}) });

const focus = useDialogFocus();
watch(id, (now) => { if (now !== null) focus.capture(); }, { flush: "sync" });
watch(printer, (p) => { if (!p) id.value = null; }); // removed meanwhile: an Undo must not open it again
const close = (): void => { id.value = null; };
function focusName(): void {
  const el = document.getElementById("printer-name") as HTMLInputElement | null;
  el?.focus();
  el?.select();
}
</script>

<template>
  <Dialog
    :visible="!!printer" modal :draggable="false" :header="t('channel.edit', { name: printer?.name || t('printers.one') })" class="printer-dialog app-chrome"
    @update:visible="(v: boolean) => { if (!v) close(); }" @show="focusName" @after-hide="focus.restore()"
  >
    <div v-if="printer && saved" class="pd">
      <TextField id="printer-name" :model-value="saved.name ?? ''" :label="t('field.name')" :placeholder="model" :maxlength="60" @update:model-value="(v) => set({ name: v })" />
      <section class="pd-part" aria-labelledby="printer-power" aria-describedby="printer-power-help">
        <h3 id="printer-power" class="oui-strong">{{ t("printer.power") }}</h3>
        <p id="printer-power-help" class="sm oui-muted">{{ t("printers.powerPick") }}</p>
        <div class="pd-two">
          <div>
            <NumberField
              :model-value="Math.round(printer.watts * 10)" :label="t('field.watts')" :scale="10" :step="100" :min="10" :max="50000" :unit="UNIT.watt" :default-value="Math.round(match!.watts * 10)" :helper="t('printer.powerHelp')"
              @update:model-value="(v) => v !== null && set({ watts: v / 10 })" @reset="set({ watts: null })"
            />
            <p class="sm oui-muted pd-sug">{{ t("printer.suggested", { watts: match!.watts, how: t(`printer.how.${match!.how}`) }) }} <span v-if="match!.estimated" class="oui-chip badge" data-tone="warn">{{ t("printer.estimated") }}</span></p>
          </div>
          <NumberField
            id="printer-hot" :model-value="saved.hotWatts == null ? null : Math.round(saved.hotWatts * 10)" :label="t('field.hotWatts')" :scale="10" :step="100" :min="10" :max="50000" :unit="UNIT.watt" nullable :helper="t('field.hotWattsHelp')"
            @update:model-value="(v) => set({ hotWatts: v === null ? null : v / 10 })"
          />
        </div>
        <PercentField id="printer-cold" :model-value="saved.coldBedBp || null" :label="t('field.coldBed')" :max="COLD_BED_BP_MAX" nullable :helper="t('field.coldBedHelp', { max: COLD_BED_MAX })" @update:model-value="(v) => set({ coldBedBp: v })" />
      </section>
      <div class="pd-two pd-part">
        <MoneyField
          :model-value="shownMachine(saved.acquisitionMinor, presetFor(currency)?.printerMinor)" :label="t('field.printerPrice')" :digits="digits" :currency="currency" :step="major" :max="10 ** 9 * major" nullable
          @update:model-value="(v) => set({ acquisitionMinor: savedMachine(v) })"
        />
        <NumberField :model-value="shownMachine(saved.lifetimeHours, presetFor(currency)?.lifetimeHours)" :label="t('field.lifetime')" :scale="1" :step="100" :max="200000" :unit="UNIT.hours" nullable @update:model-value="(v) => set({ lifetimeHours: savedMachine(v) })" />
      </div>
      <section class="pd-part" aria-labelledby="printer-known" aria-describedby="printer-known-help">
        <h3 id="printer-known" class="oui-strong">{{ t("printers.known") }}</h3>
        <p id="printer-known-help" class="sm oui-muted">{{ models.length ? `${t("printers.modelList")} ` : "" }}{{ t("printers.modelHelp") }}</p>
        <SelectField v-if="models.length" editable :model-value="model" :label="t('printers.model')" :options="models" data-testid="printer-model" @update:model-value="setModel" />
        <TextField v-else id="printer-model" :model-value="model" :label="t('printers.model')" :maxlength="120" @update:model-value="setModel" />
      </section>
    </div>
    <template #footer>
      <Button type="button" data-testid="printer-done" @click="close">{{ t("photo.done") }}</Button>
    </template>
  </Dialog>
</template>

<style>
.oui-dialog.printer-dialog { width: min(600px, calc(100vw - 32px)); max-height: calc(100vh - 64px); }
.printer-dialog .pd { display: grid; gap: var(--oui-s3); }
.printer-dialog .pd-sug { margin: 2px 0 0; }
.printer-dialog .pd-part { display: grid; gap: var(--oui-s2); padding-top: var(--oui-s3); border-top: 1px solid var(--oui-border); }
.printer-dialog .pd-part > :is(h3, p) { margin: 0; }
.printer-dialog .pd-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: var(--oui-s3); }
</style>
