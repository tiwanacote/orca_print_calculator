<script setup lang="ts">
// Settings › Costs: the non-printer defaults every new quote starts from, one kind of cost under the other (docs/ux.md §5.3 Settings 2, §7.6).
import { computed } from "vue";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { t } from "../../i18n";
import { liveCurrency as currency, liveDigits as digits, patchDefaults, store } from "../../state/store";
import { taxCosts } from "../../state/tax";
import type { Defaults } from "../../state/types";
import MoneyField from "../base/MoneyField.vue";
import NumberField from "../base/NumberField.vue";
import PercentField from "../base/PercentField.vue";
import CheckField from "../costs/CheckField.vue";
import SelectField from "../costs/SelectField.vue";
import { energyText, energyUnits, maxEnergyUnits, smallStep } from "../costs/shared";
import CostGroup from "./CostGroup.vue";
import { UNIT } from "./units";

const d = computed(() => store.settings.defaults);
const step = computed(() => smallStep(digits.value));
const major = computed(() => 10 ** digits.value);
const set = <K extends keyof Defaults>(key: K) => (v: Defaults[K] | null): void => { if (v !== null) patchDefaults({ [key]: v } as Partial<Defaults>); };
const modes = (): { value: string; label: string }[] => [
  { value: "expected_waste", label: t("field.failureMode.expected_waste") },
  { value: "plate_waste", label: t("field.failureMode.plate_waste") },
  { value: "markup", label: t("field.failureMode.markup") },
];
</script>

<template>
  <div>
    <p v-if="d.tax.bp > 0" class="sm tax-note" data-tax-costs>{{ taxCosts(d.tax) }}</p>
    <CostGroup :icon="I.zap" tone="orange" :title="t('settings.costs.power')" :help="t('settings.costs.powerHelp', { page: t('settings.group.printers') })" data-cost="power">
      <div class="form-grid">
        <MoneyField
          :model-value="energyUnits(d.energyPerKwh, digits)" :label="t('field.energy')" :digits="digits + 2" :currency="currency" :step="major" :unit="UNIT.kwh" :max="maxEnergyUnits(digits)" nullable
          @update:model-value="(v) => patchDefaults({ energyPerKwh: energyText(v, digits) })"
        />
      </div>
    </CostGroup>
    <CostGroup :icon="I.wrench" tone="cobalt" :title="t('line.maintenance')" :help="t('settings.costs.upkeepHelp')" data-cost="maintenance">
      <div class="form-grid">
        <MoneyField :model-value="d.maintenancePerHourMinor" :label="t('settings.costs.perHour')" :digits="digits" :currency="currency" :step="step" :unit="UNIT.hour" @update:model-value="set('maintenancePerHourMinor')($event)" />
      </div>
    </CostGroup>
    <CostGroup :icon="I.home" tone="lime" :title="t('settings.costs.overhead')" :help="t('settings.costs.overheadHelp')" data-cost="overhead">
      <div class="form-grid">
        <MoneyField :model-value="d.fixedPerPrintHourMinor" :label="t('field.fixedPerHour')" :digits="digits" :currency="currency" :step="step" :unit="UNIT.hour" @update:model-value="set('fixedPerPrintHourMinor')($event)" />
      </div>
    </CostGroup>
    <CostGroup :icon="I.hand" tone="sky" :title="t('section.labor')" :help="t('settings.costs.laborHelp')" data-cost="labor">
      <div class="form-grid">
        <MoneyField :model-value="d.laborPerHourMinor" :label="t('field.laborRate')" :digits="digits" :currency="currency" :step="major" :unit="UNIT.hour" nullable @update:model-value="(v) => patchDefaults({ laborPerHourMinor: v })" />
        <NumberField :model-value="d.laborMinutes" :label="t('field.laborMinutesPlate')" :scale="1" :step="5" :max="6000" :unit="UNIT.minute" :helper="t('field.laborMinutesPlateHelp')" @update:model-value="set('laborMinutes')($event)" />
        <NumberField :model-value="d.setupMinutes" :label="t('field.setupMinutes')" :scale="1" :step="5" :max="6000" :unit="UNIT.minute" :helper="t('field.setupHelp')" @update:model-value="set('setupMinutes')($event)" />
      </div>
    </CostGroup>
    <CostGroup :icon="I.refresh" tone="magenta" :title="t('line.failure')" :help="t('settings.costs.failuresHelp')" data-cost="failures">
      <div class="form-grid">
        <PercentField :model-value="d.failureBp" :label="t('field.failure')" :max="9500" @update:model-value="set('failureBp')($event)" />
        <SelectField :model-value="d.failureMode" :label="t('field.failureMode')" :options="modes()" @update:model-value="(v) => patchDefaults({ failureMode: v as Defaults['failureMode'] })" />
      </div>
      <CheckField class="check" :model-value="d.failureIncludesMachine" :label="t('field.failureMachine')" @update:model-value="(v) => patchDefaults({ failureIncludesMachine: v })" />
    </CostGroup>
  </div>
</template>

<style scoped>
.form-grid { grid-template-columns: repeat(auto-fill, minmax(min(232px, 100%), 1fr)); } /* wide enough for the longest label on one line */
.check { margin-top: var(--oui-s2); }
.tax-note { margin-bottom: 12px; }
</style>
