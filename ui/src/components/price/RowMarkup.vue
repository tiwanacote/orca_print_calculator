<script setup lang="ts">
// The markup of a row of the quote, or of one part of a product. A typed one shows the arrow that goes back to the one worked out.
import { computed } from "vue";
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import { t } from "../../i18n";
import { inThisDraft } from "../../state/draftUndo";
import { stable } from "../../state/dirty";
import { patchDraft, setRowMarkup, store } from "../../state/store";
import MarkupField from "../base/MarkupField.vue";
import { dailyView } from "./dailyView";

/** `part`: the key of one part of a product; without it, the whole row. */
const props = defineProps<{ id: string; product?: boolean; part?: string }>();
const markup = computed(() => dailyView(props.id, props.part)?.markup);

function set(bp: number): void { setRowMarkup(props.id, bp === markup.value?.auto ? null : bp, props.part); }
function reset(): void {
  const kept = () => ({ rows: store.draft.rows, out: store.draft.out }), before = kept();
  setRowMarkup(props.id, null, props.part);
  const now = stable(kept());
  showToast({ title: t("common.resetDone"), action: { label: t("common.undo"), run: inThisDraft(() => { if (stable(kept()) === now) patchDraft(before); else showToast({ title: t("draft.undoStale") }); }) } });
}
</script>

<template>
  <MarkupField
    v-if="markup" :model-value="markup.bp" :default-value="markup.auto" :label="t('field.margin')" :helper="product && !part ? t('daily.average') : undefined"
    @update:model-value="set" @reset="reset"
  />
</template>
