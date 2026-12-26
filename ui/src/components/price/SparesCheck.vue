<script setup lang="ts">
// "Charge for spare pieces": off, the pieces a whole print leaves over are in neither the price nor the profit; on, the order pays for
// whole plates. Beside it, how many are left over and where their cost is. A quote saved before this choice existed keeps its
// own rule (and the note of it, in OrderControls) until the box is touched.
import Checkbox from "@orca-plugins/ui-foundation/src/ui/Checkbox.vue";
import { computed, useId } from "vue";
import { partsProduction } from "../../engine/parts";
import { t } from "../../i18n";
import { derived, patchDraft, result } from "../../state/store";
import { orderedCount } from "./priceState";

const id = `spares-${useId()}`;
const input = computed(() => derived.value.quoteInput);
const on = computed(() => input.value.spares === "charge");
const over = computed(() => {
  const r = result.value, i = input.value;
  if (!r.ok || i.spares === undefined) return 0;
  return i.mode === "parts" ? partsProduction({ ...i, spares: "charge" }).pieces - orderedCount.value : r.runs * (i.unitsPerSet ?? 1) - i.quantity;
});
</script>

<template>
  <div class="sp" data-testid="charge-spares">
    <Checkbox :input-id="id" binary :model-value="on" @update:model-value="(v: boolean) => patchDraft({ spares: v ? 'charge' : 'ignore' })" />
    <label :for="id" class="sm">{{ t("spares.charge") }}</label>
    <span v-if="over > 0" class="oui-meta num" data-testid="spare-note">{{ t("price.spare", { n: over }) }}. {{ t(on ? "spares.in" : "spares.out") }}</span>
  </div>
</template>

<style scoped>
.sp { display: flex; flex-wrap: wrap; align-items: center; gap: 2px var(--oui-s2); min-height: 32px; }
.sp .oui-meta { white-space: normal; }
</style>
