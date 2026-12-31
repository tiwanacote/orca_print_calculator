<script setup lang="ts">
// The profit asked of each printer a day and the hours of that day. Settings › Pricing has the usual ones; the Price panel, those of
// one quote (`base*`: what its arrows go back to).
import { t } from "../../i18n";
import { DAY_HOURS } from "../../state/defaults";
import type { Defaults } from "../../state/types";
import { UNIT } from "../settings/units";
import MoneyField from "../base/MoneyField.vue";
import NumberField from "../base/NumberField.vue";

type Hours = Defaults["workday"];
const props = defineProps<{ goal: number; hours: Hours; digits: number; currency: string; baseGoal?: number; baseHours?: Hours; /** Only the hours: the prices come from the markup. */ hoursOnly?: boolean }>();
const emit = defineEmits<{ goal: [minor: number]; hours: [h: Hours]; resetGoal: [] }>();
const EACH = ["attended", "unattended"] as const;
const set = (k: (typeof EACH)[number], v: number | null): void => { if (v !== null) emit("hours", { ...props.hours, [k]: v }); };
/** No profit is an empty field, never a 0. */
const shown = (minor: number | undefined): number | null | undefined => (minor === undefined ? undefined : minor || null);
</script>

<template>
  <MoneyField
    v-if="!hoursOnly" class="df-goal" data-day="goal" :model-value="shown(goal)!" :default-value="shown(baseGoal)" :label="t('daily.goal')" :helper="t('daily.goalHelp')" :digits="digits" :currency="currency" :step="10 ** digits" nullable
    @update:model-value="(v) => emit('goal', v ?? 0)" @reset="emit('resetGoal')"
  />
  <NumberField
    v-for="k in EACH" :key="k" :data-day="k" :model-value="hours[k]" :default-value="baseHours?.[k]" :label="t(`daily.${k}`)" :helper="t(`daily.${k}Help`)" :scale="100" :step="50"
    :max="DAY_HOURS - hours[k === 'attended' ? 'unattended' : 'attended']" :unit="UNIT.hours" @update:model-value="(v) => set(k, v)" @reset="set(k, baseHours![k])"
  />
</template>
