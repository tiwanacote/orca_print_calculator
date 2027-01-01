<script setup lang="ts">
// What a row of the quote, or one part of a product, makes a day on one printer (dailyView.ts). For the shop only.
import { computed } from "vue";
import { t } from "../../i18n";
import { dailyView, rate } from "./dailyView";
import Fig from "./Fig.vue";
import FigStrip from "./FigStrip.vue";
import { m, signed } from "./priceState";

/** `part`: one part of the row, with its pieces by day and at night. `bare`: only those, for a loose part whose card says the rest. */
const props = defineProps<{ id: string; product?: boolean; part?: string; bare?: boolean }>();
const v = computed(() => dailyView(props.id, props.part));
const split = computed(() => (props.part && v.value?.split ? t("daily.split", { day: rate(v.value.split.day), night: rate(v.value.split.night) }) : undefined));
</script>

<template>
  <FigStrip v-if="v">
    <Fig
      v-if="!bare" cell="perDay" :label="t('daily.title')" :value="v.perDay === null ? '—' : signed(v.perDay)" :tone="v.under === null ? undefined : 'warn'"
      :note="v.under === null ? undefined : t('daily.under', { amount: m(v.under) })"
    />
    <Fig cell="units" :label="t(product && !part ? 'daily.products' : 'daily.pieces')" :value="v.units === null ? '—' : rate(v.units)" :note="split" />
    <Fig v-if="!bare" cell="hour" :label="t('daily.hour')" :hint="t('daily.hourHelp')" :value="v.hour === null ? '—' : m(v.hour)" />
  </FigStrip>
</template>
