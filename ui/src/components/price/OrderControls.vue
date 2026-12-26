<script setup lang="ts">
// Channel (2+ channels only) and target margin. Every product and loose part has its own quantity in the Quote table; a quote from
// before items has one here, with what its runs print: its plates are priced by whole runs, as when it was saved.
import { computed } from "vue";
import { t } from "../../i18n";
import MarkupField from "../base/MarkupField.vue";
import Stepper from "../base/Stepper.vue";
import { derived, patchDraft, pricingSettings, result, store } from "../../state/store";
import { markupTarget } from "../../state/markup";
import { byItems } from "./priceState";
import { useDefault } from "../costs/shared";
import ChannelSelect from "./ChannelSelect.vue";

const multi = computed(() => (store.draft.frozenInput?.channels ?? pricingSettings.value.channels).length >= 2); // an open quote keeps its own channels
const run = computed(() => {
  const r = result.value;
  if (!r.ok || byItems.value) return null;
  const plates = r.plates.filter((p) => p.include);
  const perRun = plates.reduce((s, p) => s + p.copies, 0);
  const per = store.draft.unitsPerSet;
  const multiCopy = plates.some((p) => p.copies > 1);
  if (store.draft.quantity === 1 && per === 1 && !multiCopy) return null;
  const pieces = (n: number) => t("qty.pieces", { n });
  return { summary: t("qty.summary", { pieces: pieces(store.draft.quantity), produced: pieces(r.runs * per), runs: t("qty.runs", { n: r.runs }), per: pieces(per) }), plates: multiCopy ? t("qty.platesPerRun", { n: perRun }) : "" };
});
const markup = useDefault("targetMarkupBp"), margin = useDefault("targetMarginBp");
const original = computed(() => markupTarget(store.draft.frozenDefaults ?? store.settings.defaults));
const reset = () => store.draft.overrides.targetMarkupBp === undefined ? margin.reset() : markup.reset();
</script>

<template>
  <div class="oc">
    <div v-if="multi" class="oui-field">
      <span class="oc-lbl">{{ t("price.channel") }}</span>
      <ChannelSelect :model-value="derived.selectedChannelId" @update:model-value="(id) => patchDraft({ channelId: id })" />
    </div>
    <div v-if="!byItems" class="oui-field oc-qty">
      <span class="oc-lbl">{{ t("field.quantity") }}</span>
      <Stepper :model-value="store.draft.quantity" :min="1" :max="100000" :label="t('field.quantity')" @update:model-value="(v) => patchDraft({ quantity: v })" />
    </div>
    <p v-if="run" class="oui-meta oc-note" data-testid="qty-summary">{{ run.summary }}<template v-if="run.plates"><br>{{ run.plates }}</template></p>
    <MarkupField
      id="price-margin" class="oc-markup" slider :model-value="markupTarget(derived.defaults)" :label="t('field.margin')" :helper="t('field.marginHelp')"
      :default-value="original" @update:model-value="markup.set" @reset="reset"
    />
  </div>
</template>

<style scoped>
.oc { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--oui-s3); align-items: start; }
.oc-lbl { font-size: var(--oui-text-sm); font-weight: 600; color: var(--oui-muted); }
.oc-note { grid-column: 1 / -1; white-space: normal; margin-top: calc(-1 * var(--oui-s1)); }
/* Markup: the field on the left, what it means beside it, so the one long explanation does not push the form down. The slider runs under both. */
.oc-markup { grid-column: 1 / -1; }
.oc-markup :deep(.nf) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--oui-s3); align-items: start; }
.oc-markup :deep(.nf-head), .oc-markup :deep(.nf-box) { grid-column: 1; }
.oc-markup :deep(.nf-help) { grid-column: 2; grid-row: 1 / span 2; margin: 0; align-self: center; }
</style>
