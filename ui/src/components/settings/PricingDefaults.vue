<script setup lang="ts">
// Settings › Pricing: what enters the quote after slicing, markup, profit per day, rounding, minimum order, the customer's tax and the discount tiers
// every new quote starts from, one subject under the other (docs/ux.md §5.3 Settings 3).
import { computed } from "vue";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { PRETTY_MODES, prettyUp } from "../../engine/quotePricing";
import { money } from "../../format";
import { intlLocale, t } from "../../i18n";
import { markupTarget, marginOf } from "../../state/markup";
import { liveCurrency as currency, liveDigits as digits, patchDefaults, patchSettings, store } from "../../state/store";
import { taxCosts } from "../../state/tax";
import type { DiscountTier, PrettyMode, QuoteStart } from "../../state/types";
import MoneyField from "../base/MoneyField.vue";
import MarkupField from "../base/MarkupField.vue";
import SelectField from "../costs/SelectField.vue";
import TaxFields from "../costs/TaxFields.vue";
import DayFields from "../price/DayFields.vue";
import DiscountTierEditor from "../price/DiscountTierEditor.vue";
import SettingGroup from "./SettingGroup.vue";

const d = computed(() => store.settings.defaults);
const major = computed(() => 10 ** digits.value);
const prettyOptions = (): { value: string; label: string }[] => PRETTY_MODES.map((m) => ({ value: m, label: t(`pretty.${m}`) }));
const SAMPLE = 12_341; // minor units: 123.41, or 12,341 in a currency without decimals. It moves under every rounding but Exact
const prettyHelp = () => PRETTY_MODES.map((m) => {
  const [from, to] = [SAMPLE, prettyUp(SAMPLE, m)].map((v) => money(v, currency.value, intlLocale()));
  return { name: t(`pretty.${m}`), help: t(`pretty.${m}Help`, { from: from!, to: to! }) };
});
const START = ["product", "parts", "empty"] as const;
const startOptions = (): { value: string; label: string }[] => START.map((v) => ({ value: v, label: t(`start.${v}`) }));
const startHelp = () => START.map((v) => ({ name: t(`start.${v}`), help: t(`start.${v}Help`, { list: t("items.unquoted") }) }));
</script>

<template>
  <div>
    <SettingGroup :icon="I.plate" tone="cobalt" :title="t('start.label')" :help="t('start.help')" :options="startHelp()" data-price="start">
      <SelectField class="pick" hide-label :model-value="store.settings.quoteStart ?? 'product'" :label="t('start.label')" :options="startOptions()" data-testid="quote-start" @update:model-value="(v) => patchSettings({ quoteStart: v as QuoteStart })" />
    </SettingGroup>
    <SettingGroup :icon="I.wallet" tone="lime" :title="t('line.profit')" :help="t('settings.pricing.profitHelp')" data-price="profit">
      <div class="form-grid">
        <MarkupField slider :model-value="markupTarget(d)" :label="t('field.margin')" @update:model-value="(v) => patchDefaults({ targetMarkupBp: v, targetMarginBp: marginOf(v) })" />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.calendar" tone="teal" :title="t('daily.title')" :help="t('daily.help')" data-price="daily">
      <div class="form-grid">
        <DayFields :goal="d.dailyProfitMinor" :hours="d.workday" :digits="digits" :currency="currency" @goal="(v) => patchDefaults({ dailyProfitMinor: v })" @hours="(v) => patchDefaults({ workday: v })" />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.ruler" tone="sky" :title="t('field.pretty')" :help="t('settings.pricing.roundingHelp')" :options="prettyHelp()" data-price="rounding">
      <SelectField class="pick" hide-label :model-value="d.pretty" :label="t('field.pretty')" :options="prettyOptions()" @update:model-value="(v) => patchDefaults({ pretty: v as PrettyMode })" />
    </SettingGroup>
    <SettingGroup :icon="I.target" tone="orange" :title="t('field.minOrder')" :help="t('settings.pricing.minimumHelp')" data-price="minimum">
      <div class="form-grid">
        <MoneyField
          :model-value="d.minOrderMinor" :label="t('settings.pricing.minimum')" :digits="digits" :currency="currency" :step="major"
          @update:model-value="(v) => v !== null && patchDefaults({ minOrderMinor: v })"
        />
      </div>
    </SettingGroup>
    <SettingGroup :icon="I.percent" tone="neutral" :title="t('section.tax')" :help="t('settings.pricing.taxHelp', { page: t('settings.group.channels') })" data-price="tax">
      <TaxFields :model-value="d.tax" @update:model-value="(v) => patchDefaults({ tax: v })" />
      <p v-if="d.tax.bp > 0" class="sm" role="status" data-tax-costs>{{ taxCosts(d.tax) }}</p>
    </SettingGroup>
    <SettingGroup :icon="I.chart" tone="violet" :title="t('tier.list')" :help="t('settings.pricing.tiersHelp')" data-price="tiers">
      <DiscountTierEditor class="tiers" :model-value="d.discountTiers" @update:model-value="(v: DiscountTier[]) => patchDefaults({ discountTiers: v })" />
    </SettingGroup>
  </div>
</template>

<style scoped>
.pick { max-width: 420px; } /* the longest choice on one line */
.tiers { max-width: 480px; }
</style>
