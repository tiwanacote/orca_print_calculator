<script setup lang="ts">
// Settings › Pricing: margin, rounding, minimum order, the customer's tax, default discount tiers (docs/ux.md §5.3 Settings 3).
import { computed } from "vue";
import { PRETTY_MODES } from "../../engine/quotePricing";
import { t } from "../../i18n";
import { markupTarget, marginOf } from "../../state/markup";
import { liveCurrency as currency, liveDigits as digits, patchDefaults, patchSettings, store } from "../../state/store";
import { taxCosts } from "../../state/tax";
import type { DiscountTier, PrettyMode, QuoteStart } from "../../state/types";
import MoneyField from "../base/MoneyField.vue";
import MarkupField from "../base/MarkupField.vue";
import SelectField from "../costs/SelectField.vue";
import TaxFields from "../costs/TaxFields.vue";
import DiscountTierEditor from "../price/DiscountTierEditor.vue";

const d = computed(() => store.settings.defaults);
const major = computed(() => 10 ** digits.value);
const prettyOptions = (): { value: string; label: string }[] => PRETTY_MODES.map((m) => ({ value: m, label: t(`pretty.${m}`) }));
const startOptions = (): { value: string; label: string }[] => (["product", "parts", "empty"] as const).map((v) => ({ value: v, label: t(`start.${v}`) }));
</script>

<template>
  <div class="stack">
    <SelectField :model-value="store.settings.quoteStart ?? 'product'" :label="t('start.label')" :options="startOptions()" :helper="t('start.help')" data-testid="quote-start" @update:model-value="(v) => patchSettings({ quoteStart: v as QuoteStart })" />
    <div class="form-grid">
      <MarkupField slider :model-value="markupTarget(d)" :label="t('field.margin')" :helper="t('field.marginHelp')" @update:model-value="(v) => patchDefaults({ targetMarkupBp: v, targetMarginBp: marginOf(v) })" />
      <SelectField :model-value="d.pretty" :label="t('field.pretty')" :options="prettyOptions()" :helper="t('pretty.help')" @update:model-value="(v) => patchDefaults({ pretty: v as PrettyMode })" />
      <MoneyField
        :model-value="d.minOrderMinor" :label="t('field.minOrder')" :digits="digits" :currency="currency" :step="major" :helper="t('field.minOrderHelp')"
        @update:model-value="(v) => v !== null && patchDefaults({ minOrderMinor: v })"
      />
    </div>
    <div role="group" aria-labelledby="settings-tax-l">
      <p class="sm oui-muted lbl" id="settings-tax-l">{{ t("section.tax") }}</p>
      <TaxFields :model-value="d.tax" @update:model-value="(v) => patchDefaults({ tax: v })" />
      <p v-if="d.tax.bp > 0" class="sm" role="status" data-tax-costs>{{ taxCosts(d.tax) }}</p>
    </div>
    <div>
      <p class="sm oui-muted lbl">{{ t("pricing.defaultTiers") }}</p>
      <DiscountTierEditor :model-value="d.discountTiers" @update:model-value="(v: DiscountTier[]) => patchDefaults({ discountTiers: v })" />
    </div>
  </div>
</template>

<style scoped>
.stack > * + * { margin-top: 16px; }
.lbl { min-height: 24px; line-height: 24px; }
</style>
