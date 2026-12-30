<script setup lang="ts">
// The printer a plate is priced with (docs/ux.md §5.3): the one it was sliced for, or another of the workshop's picked here. An
// open saved quote names the one it was priced with; a quote from before items has one printer for all, in the costs.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Menu from "@orca-plugins/ui-foundation/src/ui/Menu.vue";
import { computed, ref } from "vue";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { t } from "../../i18n";
import { listPrinters, pickedPrinter, slicedFor } from "../../state/printers";
import { currency, derived, pricingHost, pricingSettings, setPlateControl, store } from "../../state/store";
import type { HostPlate, PlateSnapshot } from "../../state/types";
import { gotoSettings } from "../costs/shared";
import { addPrinter } from "../settings/printerOps";

const props = defineProps<{ plate: HostPlate | PlateSnapshot; include: boolean }>();
const n = computed(() => props.plate.index + 1);
const printer = computed(() => derived.value.printers[props.plate.index]);
const fixed = computed(() => !!store.draft.frozenInput);
const listed = computed(() => listPrinters({ settings: pricingSettings.value, host: pricingHost.value, currency: currency.value }));
const picked = computed(() => pickedPrinter(pricingSettings.value.printers, props.plate, store.draft.plates[props.plate.index]) !== null);
const unlisted = computed(() => !fixed.value && !!printer.value && printer.value.id === null && !!printer.value.model);
const pick = (id: string | null): void => setPlateControl(props.plate.index, { printer: id === null ? undefined : { id, slice: slicedFor(props.plate) } });

const menu = ref<InstanceType<typeof Menu> | null>(null);
const open = ref(false);
const items = computed(() => [
  ...listed.value.map((p) => ({ key: p.id!, label: p.name, on: p.id === printer.value?.id, command: () => pick(p.id) })),
  ...(picked.value ? [{ key: "auto", label: t("plate.printerAuto"), command: () => pick(null) }] : []),
  ...(unlisted.value ? [{ key: "add", label: t("printers.addNamed", { model: printer.value!.model! }), command: () => addPrinter(printer.value!.model!, true) }] : []),
  { separator: true },
  { key: "edit", label: t("printers.manage"), command: () => gotoSettings("settings-printers") },
]);
</script>

<template>
  <p v-if="fixed && printer?.name" class="pr oui-meta" data-testid="plate-printer"><OuiIcon :icon="I.printer" :size="14" /><span class="oui-truncate">{{ printer.name }}</span></p>
  <div v-else-if="!fixed && !store.draft.byPlates && (printer?.name || listed.length)" class="pr">
    <Button
      text severity="secondary" size="small" type="button" class="pr-btn" data-testid="plate-printer" aria-haspopup="menu" :aria-expanded="open"
      :aria-label="printer?.name ? t('plate.printer', { n, name: printer.name }) : t('plate.choosePrinter', { n })" :title="t('plate.choosePrinter', { n })" @click="menu?.toggle($event)"
    ><OuiIcon :icon="I.printer" :size="14" /><span class="oui-truncate">{{ printer?.name || t("header.noPrinter") }}</span><OuiIcon :icon="I.chevronDown" :size="12" /></Button>
    <span v-if="unlisted && include" class="oui-chip" data-tone="warn" :title="t('flag.printerUnlisted', { model: printer!.model! })">{{ t("printers.unlisted") }}</span>
    <Menu ref="menu" popup :model="items" :aria-label="t('plate.choosePrinter', { n })" class="opc-menu" @show="open = true" @hide="open = false">
      <template #item="{ item, props: p }">
        <a v-bind="p.action" class="mi" :aria-current="item.on ? 'true' : undefined"><span class="oui-truncate">{{ item.label }}</span><OuiIcon v-if="item.on" :icon="I.check" :size="14" /></a>
      </template>
    </Menu>
  </div>
</template>

<style scoped>
.pr { display: flex; flex-wrap: wrap; align-items: center; gap: 2px var(--oui-s2); min-width: 0; margin: 0 0 2px; }
p.pr.oui-meta { gap: 4px; }
.pr-btn { gap: 4px; min-width: 0; max-width: 100%; margin-inline-start: -6px; padding-inline: 6px; }
.mi { display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 8px 12px; text-decoration: none; color: inherit; cursor: pointer; }
.mi > * + * { margin-left: 12px; }
</style>
