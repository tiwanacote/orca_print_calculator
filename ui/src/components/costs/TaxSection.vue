<script setup lang="ts">
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
// Customer tax: what this quote adds for the customer (or says its prices include). One overridable default object, like shipping.
import { computed } from "vue";
import { intlLocale, t } from "../../i18n";
import { taxSummary } from "../../state/tax";
import type { OverridableKey } from "../../state/types";
import ResetButton from "../base/ResetButton.vue";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import Section from "../base/Section.vue";
import { foreignCurrency, hasOverride, hasProblem, saveSectionDefaults, useDefault, useOpen } from "./shared";
import TaxFields from "./TaxFields.vue";

const KEYS: OverridableKey[] = ["tax"];
const tax = useDefault("tax");
const { open, set: setOpen } = useOpen("tax", () => false);
const edited = computed(() => hasOverride(KEYS));
</script>

<template>
  <Section id="tax" :icon="I.percent" tone="neutral" :title="t('section.tax')" :summary="taxSummary(tax.value.value, intlLocale())" :open="open" :overridden="edited" :invalid="hasProblem('tax')" @update:open="setOpen">
    <div v-if="edited" class="head row">
      <span class="ovr-dot" aria-hidden="true" />
      <span class="oui-sr">{{ t("a11y.edited") }}</span>
      <span class="sm oui-muted">{{ t("section.tax") }}</span>
      <ResetButton :label="t('section.tax')" :default-text="taxSummary(tax.base.value, intlLocale())" @click="tax.reset" />
    </div>
    <TaxFields :model-value="tax.value.value" @update:model-value="tax.set" />
    <div v-if="edited && !foreignCurrency" class="foot hairline"><Button text type="button" @click="saveSectionDefaults(KEYS)">{{ t("section.saveDefaults") }}</Button></div>
  </Section>
</template>

<style scoped>
.head { min-height: 24px; margin-bottom: 4px; }
.head > * + * { margin-left: 4px; }
.foot { margin-top: var(--oui-s3); padding-top: var(--oui-s2); }
</style>
