<script setup lang="ts">
// Settings › Costs: the non-printer defaults every new quote starts from, one kind of cost under the other (docs/ux.md §5.3 Settings 2, §7.6).
import { computed } from "vue";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { t } from "../../i18n";
import { liveCurrency as currency, liveDigits as digits, patchDefaults, store } from "../../state/store";
import { taxCosts } from "../../state/tax";
import type { Defaults, ShippingMode } from "../../state/types";
import MoneyField from "../base/MoneyField.vue";
import NumberField from "../base/NumberField.vue";
import PercentField from "../base/PercentField.vue";
import Segmented from "../base/Segmented.vue";
import { energyText, energyUnits, maxEnergyUnits, smallStep } from "../costs/shared";
import FilamentList from "./FilamentList.vue";
import SettingGroup from "./SettingGroup.vue";
import { UNIT } from "./units";

const d = computed(() => store.settings.defaults);
const step = computed(() => smallStep(digits.value));
const major = computed(() => 10 ** digits.value);
const set = <K extends keyof Defaults>(key: K) => (v: Defaults[K] | null): void => { if (v !== null) patchDefaults({ [key]: v } as Partial<Defaults>); };
const SHIPPING = ["none", "customer", "absorbed"] as const;
const shippingOptions = (): { value: ShippingMode; label: string }[] => SHIPPING.map((m) => ({ value: m, label: t(`shipping.${m}`) }));
const setShipping = (mode: ShippingMode): void => patchDefaults({ shipping: { mode, minor: mode === "none" ? 0 : d.value.shipping.minor } });
</script>

<template>
  <div>
    <p v-if="d.tax.bp > 0" class="sm tax-note" data-tax-costs>{{ taxCosts(d.tax) }}</p>
    <SettingGroup :icon="I.spool" tone="magenta" :title="t('line.filament')" :help="t('settings.costs.filamentHelp')" data-cost="filament">
      <div class="form-grid">
        <MoneyField :model-value="d.filamentPerKgMinor" :label="t('filament.general')" :digits="digits" :currency="currency" :step="major" :unit="UNIT.kg" nullable :helper="t('filament.generalHelp')" @update:model-value="(v) => patchDefaults({ filamentPerKgMinor: v || null })" />
      </div>
      <FilamentList />
    </SettingGroup>
    <SettingGroup :icon="I.zap" tone="orange" :title="t('settings.costs.power')" :help="t('settings.costs.powerHelp', { page: t('settings.group.printers') })" data-cost="power">
      <div class="form-grid">
        <MoneyField
          :model-value="energyUnits(d.energyPerKwh, digits)" :label="t('field.energy')" :digits="digits + 2" :currency="currency" :step="major" :unit="UNIT.kwh" :max="maxEnergyUnits(digits)" nullable
          @update:model-value="(v) => patchDefaults({ energyPerKwh: energyText(v, digits) })"
        />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.wrench" tone="cobalt" :title="t('line.maintenance')" :help="t('settings.costs.upkeepHelp')" data-cost="maintenance">
      <div class="form-grid">
        <MoneyField :model-value="d.maintenancePerHourMinor" :label="t('settings.costs.perHour')" :digits="digits" :currency="currency" :step="step" :unit="UNIT.hour" @update:model-value="set('maintenancePerHourMinor')($event)" />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.home" tone="lime" :title="t('settings.costs.overhead')" :help="t('settings.costs.overheadHelp')" data-cost="overhead">
      <div class="form-grid">
        <MoneyField :model-value="d.fixedPerPrintHourMinor" :label="t('field.fixedPerHour')" :digits="digits" :currency="currency" :step="step" :unit="UNIT.hour" @update:model-value="set('fixedPerPrintHourMinor')($event)" />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.hand" tone="sky" :title="t('section.labor')" :help="t('settings.costs.laborHelp')" data-cost="labor">
      <div class="form-grid">
        <MoneyField :model-value="d.laborPerHourMinor" :label="t('field.laborRate')" :digits="digits" :currency="currency" :step="major" :unit="UNIT.hour" nullable @update:model-value="(v) => patchDefaults({ laborPerHourMinor: v })" />
        <NumberField :model-value="d.laborMinutes" :label="t('field.laborMinutesPlate')" :scale="1" :step="5" :max="6000" :unit="UNIT.minute" :helper="t('field.laborMinutesPlateHelp')" @update:model-value="set('laborMinutes')($event)" />
        <NumberField :model-value="d.setupMinutes" :label="t('field.setupMinutes')" :scale="1" :step="5" :max="6000" :unit="UNIT.minute" :helper="t('field.setupHelp')" @update:model-value="set('setupMinutes')($event)" />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.refresh" tone="magenta" :title="t('line.failure')" :help="t('settings.costs.failuresHelp')" data-cost="failures">
      <div class="form-grid">
        <PercentField :model-value="d.failureBp" :label="t('field.failure')" :max="9500" @update:model-value="set('failureBp')($event)" />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.truck" tone="cobalt" :title="t('section.shipping')" :help="t('settings.costs.shippingHelp')" :options="SHIPPING.map((m) => ({ name: t(`shipping.${m}`), help: t(`shipping.${m}Help`) }))" data-cost="shipping">
      <div class="ship">
        <Segmented :options="shippingOptions()" :model-value="d.shipping.mode" :label="t('field.shipping')" @update:model-value="setShipping" />
        <MoneyField
          v-if="d.shipping.mode !== 'none'" :model-value="d.shipping.minor" :label="t('field.shippingAmount')" :digits="digits" :currency="currency" :step="major"
          @update:model-value="(v) => v !== null && patchDefaults({ shipping: { mode: d.shipping.mode, minor: v } })"
        />
      </div>
    </SettingGroup>
  </div>
</template>

<style scoped>
.tax-note { margin-bottom: 12px; }
.ship { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--oui-s3); }
</style>
