<script setup lang="ts">
// The customer's tax: its name, its rate, and whether prices already include it. The same fields in Settings › Pricing (the shop's
// own) and in the calculator (this quote's). At 0% there is no tax, and nothing to choose about it.
import { MAX_TAX_BP } from "../../engine/quotePricing";
import { t } from "../../i18n";
import { TAX_NAME_MAX } from "../../state/tax";
import type { QuoteTax } from "../../state/types";
import PercentField from "../base/PercentField.vue";
import TextField from "../settings/TextField.vue";
import CheckField from "./CheckField.vue";

const props = defineProps<{ modelValue: QuoteTax }>();
const emit = defineEmits<{ "update:modelValue": [value: QuoteTax] }>();
const patch = (p: Partial<QuoteTax>): void => emit("update:modelValue", { ...props.modelValue, ...p });
</script>

<template>
  <div data-tax-fields>
    <div class="form-grid">
      <TextField :model-value="modelValue.name" :label="t('field.taxName')" :maxlength="TAX_NAME_MAX" :placeholder="t('field.taxNameExamples')" :helper="t('field.taxNameHelp', { tax: t('field.tax') })" @update:model-value="(v) => patch({ name: v })" />
      <PercentField :model-value="modelValue.bp" :label="t('field.taxRate')" :max="MAX_TAX_BP" :step="50" :helper="t('field.taxRateHelp')" @update:model-value="(v) => v !== null && patch({ bp: v })" />
    </div>
    <div v-if="modelValue.bp > 0" class="checks">
      <CheckField :model-value="modelValue.included" :label="t('field.taxIncluded')" @update:model-value="(v) => patch({ included: v })" />
      <CheckField :model-value="modelValue.shipping" :label="t('field.taxShipping')" @update:model-value="(v) => patch({ shipping: v })" />
    </div>
  </div>
</template>

<style scoped>
.checks { margin-top: var(--oui-s2); }
</style>
