<script setup lang="ts">
// Under a row of the Quote table, and under each part of an opened one: its markup, to be changed there, and what it makes a day on
// one printer. A typed markup shows the arrow that goes back to the one worked out. For the shop only.
import { computed } from "vue";
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import { t } from "../../i18n";
import { inThisDraft } from "../../state/draftUndo";
import { stable } from "../../state/dirty";
import { MAX_PIECES } from "../../state/items";
import { patchDraft, setFullPlate, setRowMarkup, store } from "../../state/store";
import MarkupField from "../base/MarkupField.vue";
import Stepper from "../base/Stepper.vue";
import { dailyView, rate } from "./dailyView";
import { m, signed } from "./priceState";

/** `part`: one part of the row, with what its plate takes; `bare`: only that, for a loose part whose row already says the rest. */
const props = defineProps<{ id: string; name: string; product?: boolean; part?: string; bare?: boolean }>();
const v = computed(() => dailyView(props.id, props.part));
const key = computed(() => (props.product && props.part !== undefined ? props.part : undefined));

function set(bp: number): void { setRowMarkup(props.id, bp === v.value?.markup.auto ? null : bp, key.value); }
function reset(): void {
  const kept = () => ({ rows: store.draft.rows, out: store.draft.out }), before = kept();
  setRowMarkup(props.id, null, key.value);
  const now = stable(kept());
  showToast({ title: t("common.resetDone"), action: { label: t("common.undo"), run: inThisDraft(() => { if (stable(kept()) === now) patchDraft(before); else showToast({ title: t("draft.undoStale") }); }) } });
}
</script>

<template>
  <div v-if="v" class="rd" role="group" :aria-label="t('daily.rowOf', { name })" :data-daily="part ?? id">
    <template v-if="!bare">
      <MarkupField class="rd-mk" width="sm" :model-value="v.markup.bp" :default-value="v.markup.auto" :label="t('field.margin')" :helper="product && !part ? t('daily.average') : undefined" @update:model-value="set" @reset="reset" />
      <p class="rd-fig num" :class="{ under: v.under !== null }" data-cell="perDay">
        <span class="oui-meta">{{ t("daily.title") }}</span><strong>{{ v.perDay === null ? "—" : signed(v.perDay) }}</strong>
        <span v-if="v.under !== null" class="oui-meta rd-note" data-cell="under">{{ t("daily.under", { amount: m(v.under) }) }}</span>
      </p>
    </template>
    <p class="rd-fig num" data-cell="units">
      <span class="oui-meta">{{ t(product && !part ? "daily.products" : "daily.pieces") }}</span><span>{{ v.units === null ? "—" : rate(v.units) }}</span>
      <span v-if="part && v.split" class="oui-meta rd-note" data-cell="split">{{ t("daily.split", { day: rate(v.split.day), night: rate(v.split.night) }) }}</span>
    </p>
    <p v-if="!bare" class="rd-fig num" data-cell="hour" :title="t('daily.hourHelp')"><span class="oui-meta">{{ t("daily.hour") }}</span><span>{{ v.hour === null ? "—" : m(v.hour) }}</span></p>
    <div v-if="part" class="rd-fig rd-full">
      <span class="oui-meta" :title="t('daily.fullHelp')">{{ t("daily.full") }}</span>
      <Stepper :model-value="v.full.now" :min="v.full.held" :max="Math.max(MAX_PIECES, v.full.held)" :label="t('daily.fullOf', { name })" @update:model-value="(n) => setFullPlate(part!, n)" />
      <span v-if="bare" class="oui-meta rd-note">{{ t("daily.fullHelp") }}</span>
    </div>
  </div>
</template>

<style scoped>
.rd { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--oui-s2) var(--oui-s5); }
.rd-mk { flex: 0 0 128px; }
.rd-fig { display: grid; align-content: start; min-width: 104px; margin: 0; }
.rd-fig > .oui-meta { font-size: var(--oui-text-xs); white-space: normal; }
.rd-fig > .oui-meta:first-child { min-height: 24px; line-height: 24px; } /* in line with the label of the markup field */
.rd-fig > :nth-child(2):not(.stepper) { line-height: 32px; } /* and with its box */
.rd-note { max-width: 26ch; }
.under > strong, .under > .rd-note { color: var(--oui-warning); }
/* one under the other: nothing beside them to be in line with */
@container items (max-width: 439px) { .rd-fig[data-cell=units] > :nth-child(-n + 2), .rd-fig[data-cell=hour] > :nth-child(-n + 2) { min-height: 0; line-height: normal; } }
</style>
