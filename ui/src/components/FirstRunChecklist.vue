<script setup lang="ts">
// Inline 3-step setup checklist above the plate list; never a modal (docs/ux.md §2.4).
// A row shows its check as soon as its value is valid, but collapses only when focus leaves it, so typing is never interrupted.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed, nextTick, reactive, watch } from "vue";
import { money, percent, perKwh } from "../format";
import { t } from "../i18n";
import { liveCurrency as currency, liveDigits as digits, finishOnboarding, locale, patchDefaults, store } from "../state/store";
import { markupTarget, marginOf } from "../state/markup";
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import { OuiIcon, OuiPanel } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import MoneyField from "./base/MoneyField.vue";
import MarkupField from "./base/MarkupField.vue";
import { energyText, energyUnits, maxEnergyUnits } from "./costs/shared";
import { UNIT } from "./settings/units";

type Row = "filament" | "energy" | "time";
const d = computed(() => store.settings.defaults);
const done = computed<Record<Row, boolean>>(() => ({
  filament: d.value.filamentPerKgMinor !== null,
  energy: d.value.energyPerKwh !== null,
  time: d.value.laborPerHourMinor !== null,
}));
const collapsed = reactive<Record<Row, boolean>>({ filament: done.value.filament, energy: done.value.energy, time: done.value.time });
const rows: Row[] = ["filament", "energy", "time"];

function leave(row: Row, e: FocusEvent): void {
  const li = e.currentTarget as HTMLElement;
  if (!li.contains(e.relatedTarget as Node | null) && done.value[row]) collapsed[row] = true;
}
async function reopen(row: Row): Promise<void> {
  collapsed[row] = false;
  await nextTick();
  document.querySelector<HTMLElement>(`[data-row="${row}"] input`)?.focus();
}
const summary = (row: Row): string => {
  if (row === "filament") return d.value.filamentPerKgMinor === null ? "" : `${money(d.value.filamentPerKgMinor, currency.value, locale.value)}${UNIT.kg}`;
  if (row === "energy") { const u = energyUnits(d.value.energyPerKwh, digits.value); return u === null ? "" : perKwh(u, currency.value, locale.value); }
  const rate = d.value.laborPerHourMinor;
  return rate === null ? "" : t("setup.timeDone", { rate: money(rate, currency.value, locale.value), margin: percent(markupTarget(d.value), locale.value) });
};
// Connecting Spoolman can switch the currency (a guessed USD becomes the spools'). Typed amounts keep their digits, so say so.
watch(currency, (now, was) => {
  if (now !== was && (d.value.energyPerKwh !== null || d.value.laborPerHourMinor !== null)) showToast({ title: t("setup.currencyChanged", { currency: now }), timeout: 12000 });
});
const title = (row: Row): string => t(row === "filament" ? "setup.filament" : row === "energy" ? "setup.energy" : "setup.time");
</script>

<template>
  <OuiPanel class="fr" :icon="I.wrench" :hint-label="t('setup.title')" aria-labelledby="setup-title">
    <template #title><span id="setup-title">{{ t("setup.title") }}</span></template>
    <!-- what the plugin is allowed to read: behind the (i), said in full in Settings > About -->
    <template #hint><span class="fr-perm">{{ t("setup.permission") }}</span></template>
    <!-- the checklist is a notice too: closing it is the same as Done (onboarding is saved) -->
    <template #actions><Button text severity="secondary" size="small" type="button" class="icon-btn-sm" :aria-label="t('common.close')" :title="t('common.close')" data-setup-close @click="finishOnboarding()"><OuiIcon :icon="I.x" :size="14" /></Button></template>
    <ol class="fr-rows">
      <li v-for="row in rows" :key="row" class="fr-row" :data-row="row" @focusout="leave(row, $event)">
        <span class="fr-mark" :class="{ on: done[row] }" aria-hidden="true"><OuiIcon v-if="done[row]" :icon="I.check" :size="12" /></span>
        <div class="fr-main">
          <p v-if="collapsed[row] && done[row]" class="fr-line">
            <span class="fr-title">{{ title(row) }}</span><span class="oui-muted"> · {{ summary(row) }}</span>
            <Button text type="button" class="fr-edit" @click="reopen(row)">{{ t("setup.edit") }}</Button>
          </p>
          <template v-else>
            <p class="fr-title">{{ title(row) }}</p>
            <MoneyField
              v-if="row === 'filament'" :model-value="d.filamentPerKgMinor" :label="t('filament.general')" :digits="digits" :currency="currency" :step="10 ** digits" :unit="UNIT.kg" nullable
              :helper="t('setup.filamentHelp')" width="md" @update:model-value="(v) => patchDefaults({ filamentPerKgMinor: v || null })"
            />
            <MoneyField
              v-else-if="row === 'energy'" :model-value="energyUnits(d.energyPerKwh, digits)" :label="t('field.energy')" :digits="digits + 2" :currency="currency" :step="10 ** digits" :unit="UNIT.kwh" :max="maxEnergyUnits(digits)" nullable
              :helper="t('field.energyHelp')" width="md" @update:model-value="(v) => patchDefaults({ energyPerKwh: energyText(v, digits) })"
            />
            <div v-else class="row fr-time">
              <MoneyField :model-value="d.laborPerHourMinor" :label="t('field.laborRate')" :digits="digits" :currency="currency" :step="10 ** digits" :unit="UNIT.hour" nullable width="md" @update:model-value="(v) => patchDefaults({ laborPerHourMinor: v })" />
              <MarkupField :model-value="markupTarget(d)" :label="t('field.margin')" width="sm" @update:model-value="(v) => patchDefaults({ targetMarkupBp: v, targetMarginBp: marginOf(v) })" />
            </div>
          </template>
        </div>
      </li>
    </ol>
    <template #footer><Button type="button" @click="finishOnboarding()"><OuiIcon :icon="I.check" :size="14" /><span>{{ t("setup.done") }}</span></Button></template>
  </OuiPanel>
</template>

<style scoped>
.fr-rows { list-style: none; margin: 0; padding: 0; }
.fr-row { display: grid; grid-template-columns: 20px minmax(0, 1fr); grid-column-gap: 12px; padding: 10px 0; }
.fr-row + .fr-row { border-top: 1px solid var(--oui-border); }
.fr-mark { width: 18px; height: 18px; margin-top: 1px; border: 1.5px solid var(--oui-border); border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; }
.fr-mark.on { background: var(--oui-primary); border-color: var(--oui-primary); color: var(--oui-on-primary); }
.fr-mark :deep(svg) { width: 12px; height: 12px; }
.fr-title { font-weight: 600; }
.fr-main > * + * { margin-top: 6px; }
.fr-line :deep(.fr-edit) { padding: 2px 6px; }
.fr-time { align-items: flex-start; }
</style>
