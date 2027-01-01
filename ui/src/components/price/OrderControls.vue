<script setup lang="ts">
// Channel (2+ channels only) and target margin. Every product and loose part has its own quantity in the Quote panel; a quote from
// before items has one here, with what its runs print: its plates are priced by whole runs, as when it was saved.
// What sets the prices of this quote: the profit each printer has to make a day, which works out the markup of every row, or one markup
// for all. The hours of the day are the quote's own too, for a day with overtime.
import { computed, ref, watch } from "vue";
import { t } from "../../i18n";
import MarkupField from "../base/MarkupField.vue";
import Segmented from "../base/Segmented.vue";
import Stepper from "../base/Stepper.vue";
import { currency, derived, digits, patchDraft, pricingSettings, result, store } from "../../state/store";
import { markupTarget } from "../../state/markup";
import { byItems } from "./priceState";
import { useDefault } from "../costs/shared";
import ChannelSelect from "./ChannelSelect.vue";
import DayFields from "./DayFields.vue";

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
const goal = useDefault("dailyProfitMinor"), hours = useDefault("workday");
/** The daily profit was chosen: its field stays while it is empty. */
const chosen = ref(false);
let last = 0; // so that a look at the fixed markup does not lose the amount
watch(() => store.draft.gen, () => { chosen.value = false; last = 0; });
const mode = computed(() => (goal.value.value > 0 || chosen.value ? "day" : "fixed"));
const modes = computed(() => [{ value: "day" as const, label: t("daily.byDay") }, { value: "fixed" as const, label: t("daily.fixed") }]);
function setGoal(minor: number): void { chosen.value = true; goal.set(minor); }
function setMode(to: "day" | "fixed"): void {
  if (to === mode.value) return;
  if (to === "day") return setGoal(goal.base.value || last);
  last = goal.value.value;
  chosen.value = false;
  goal.set(0);
}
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
    <div v-if="byItems" class="oui-field oc-wide">
      <span class="oc-lbl">{{ t("daily.mode") }}</span>
      <Segmented :options="modes" :model-value="mode" :label="t('daily.mode')" data-testid="price-mode" @update:model-value="setMode" />
    </div>
    <MarkupField
      v-if="!byItems || mode === 'fixed'"
      id="price-margin" class="oc-markup" slider :model-value="markupTarget(derived.defaults)" :label="t('field.margin')" :helper="t('field.marginHelp')"
      :default-value="original" @update:model-value="markup.set" @reset="reset"
    />
    <DayFields
      v-if="byItems" :hours-only="mode === 'fixed'" :goal="goal.value.value" :base-goal="goal.base.value" :hours="hours.value.value" :base-hours="hours.base.value" :digits="digits" :currency="currency"
      @goal="setGoal" @reset-goal="goal.reset" @hours="hours.set"
    />
    <p v-if="byItems && mode === 'day'" class="oui-meta oc-note" data-testid="day-note">{{ t(goal.value.value > 0 ? "daily.byDayHelp" : "daily.empty") }}</p>
  </div>
</template>

<style scoped>
.oc { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--oui-s3); align-items: start; }
.oc-lbl { font-size: var(--oui-text-sm); font-weight: 600; color: var(--oui-muted); }
.oc-note { grid-column: 1 / -1; white-space: normal; margin-top: calc(-1 * var(--oui-s1)); }
.oc-wide, .oc :deep(.df-goal) { grid-column: 1 / -1; }
.oc :deep(.df-goal) { max-width: 50%; }
/* Markup: the field on the left, what it means beside it, so the one long explanation does not push the form down. The slider runs under both. */
.oc-markup { grid-column: 1 / -1; }
.oc-markup :deep(.nf) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--oui-s3); align-items: start; }
.oc-markup :deep(.nf-head), .oc-markup :deep(.nf-box) { grid-column: 1; }
.oc-markup :deep(.nf-help) { grid-column: 2; grid-row: 1 / span 2; margin: 0; align-self: center; }
</style>
