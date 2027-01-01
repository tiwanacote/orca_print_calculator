<script setup lang="ts">
// Settings › Printers: the workshop's printers. OrcaSlicer says which one a plate was sliced for; the list says what it costs to
// run. The pencil opens a printer in its window (docs/ux.md §5.3).
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed } from "vue";
import { money, wattsOf } from "../../format";
import { numberFormat } from "../../engine/money";
import { t } from "../../i18n";
import { hasWear, listPrinters, machineOf, type PlatePrinter } from "../../state/printers";
import { derived, liveCurrency as currency, locale } from "../../state/store";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import PrinterDialog from "./PrinterDialog.vue";
import { addPrinter, editingPrinter, liveShop, newPrinter, removePrinter } from "./printerOps";
import { UNIT } from "./units";

const printers = computed(() => listPrinters(liveShop()));
/** What OrcaSlicer reports, selected now or on a plate, that the list does not have. */
const missing = computed(() => {
  const { printer, printers: on } = derived.value;
  const has = (model: string) => printers.value.some((p) => p.model?.toLowerCase() === model.trim().toLowerCase());
  return [...new Set([printer, ...Object.values(on)].flatMap((p) => (p.id === null && p.model && !has(p.model) ? [p.model] : [])))];
});
const summary = (p: PlatePrinter): string => [
  ...(p.model && p.model !== p.name ? [p.model] : []), wattsOf(p, locale.value),
  ...(p.acquisitionMinor === null ? [] : [money(p.acquisitionMinor, currency.value, locale.value)]),
  ...(p.lifetimeHours === null ? [] : [`${numberFormat(locale.value).format(p.lifetimeHours)} ${UNIT.hours}`]),
].join(" · ");
</script>

<template>
  <div class="pp">
    <p class="sm oui-muted">{{ t("printers.help") }}</p>
    <p v-if="!printers.length" class="oui-muted">{{ t("printers.empty") }}</p>
    <ul v-if="printers.length || missing.length" class="pp-list">
      <li v-for="p in printers" :key="p.id!" class="pp-row" data-printer>
        <span class="pp-main">
          <span class="pp-name oui-truncate">{{ p.name }}</span>
          <span class="sm oui-muted num">{{ summary(p) }}</span>
        </span>
        <span v-if="p.id === derived.printer.id" class="oui-chip badge" data-tone="primary">{{ t("printers.current") }}</span>
        <span v-if="!hasWear(machineOf(p))" class="oui-chip badge" data-tone="warn">{{ t("printers.noWear") }}</span>
        <Button text severity="secondary" type="button" class="icon-btn" aria-haspopup="dialog" :aria-label="t('channel.edit', { name: p.name })" @click="editingPrinter = p.id"><OuiIcon :icon="I.edit" /></Button>
        <Button text severity="secondary" type="button" class="icon-btn" :aria-label="t('common.removeNamed', { name: p.name })" @click="removePrinter(p.id!)"><OuiIcon :icon="I.trash" /></Button>
      </li>
      <li v-for="m in missing" :key="m" class="pp-row" data-printer-missing>
        <span class="pp-main">
          <span class="pp-name oui-truncate oui-muted">{{ m }}</span>
          <span class="sm oui-muted">{{ t("printers.unlisted") }}</span>
        </span>
        <Button severity="secondary" size="small" type="button" @click="addPrinter(m)"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("printers.addToList") }}</span></Button>
      </li>
    </ul>
    <Button text type="button" data-testid="printer-add" @click="newPrinter"><OuiIcon :icon="I.plus" /><span>{{ t("printers.one") }}</span></Button>
    <PrinterDialog v-model:printer-id="editingPrinter" />
  </div>
</template>

<style scoped>
.pp > * + * { margin-top: 8px; }
.pp-list { list-style: none; margin-bottom: 0; padding: 0; border-top: 1px solid var(--oui-border); }
.pp-row { display: flex; align-items: center; min-height: 48px; padding: 4px 0; border-bottom: 1px solid var(--oui-border); }
.pp-row > * + * { margin-left: 8px; }
.pp-main { display: grid; flex: 1 1 auto; min-width: 0; }
.pp-name { font-weight: 500; }
</style>
