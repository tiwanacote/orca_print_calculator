<script setup lang="ts">
// One filament of a plate: what it is, how much of it, what a kg costs and why. "Change" chooses another for every plate that loads
// the same preset and color; the pencil edits the chosen one for this quote. An open saved quote is edited the same way.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { grams, safeColor } from "../../format";
import { t } from "../../i18n";
import { chooseFilament, isChosen } from "../../state/filamentActions";
import { isFallback } from "../../state/derive";
import { locale, store } from "../../state/store";
import type { SlotMatchView } from "../../state/types";
import { elOf } from "../base/el";
import UndoArrow from "../base/UndoArrow.vue";
import { OuiIcon, OuiSwatch } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { editInQuote } from "../settings/filamentOps";
import FilamentPicker from "./FilamentPicker.vue";
import { takePick, pickRequest } from "./pickRequest";
import { filamentText, perKg, presetName, pricedByText } from "./slots";

const props = defineProps<{ match: SlotMatchView }>();
const anchor = ref<HTMLElement | null>(null);
const open = ref(false);
const sliced = computed(() => presetName(props.match.slot.preset) || props.match.slot.material || "");
const name = computed(() => (props.match.filament ? filamentText(props.match.filament) : sliced.value));
const g = computed(() => (props.match.slot.grams === null ? null : grams(props.match.slot.grams, locale.value)));
const hint = computed(() => !store.draft.frozenPlates && isFallback(props.match));
// A "Choose a filament" flag asked for this slot: open its picker (after the card has opened its rows).
const checkRequest = (): void => { if (takePick(props.match.plateIndex, props.match.slot.n)) open.value = true; };
onMounted(checkRequest);
watch(() => pickRequest.seq, () => void nextTick(checkRequest));
</script>

<template>
  <div class="mrow" tabindex="-1" role="group" :aria-label="`${match.slot.n} ${name}`">
    <span class="n num oui-muted">{{ match.slot.n }}</span>
    <span class="who">
      <OuiSwatch v-if="match.filament" :color="safeColor(match.filament.color)" :size="16" />
      <span class="names">
        <span class="preset oui-truncate" :title="name">{{ name }}</span>
        <span v-if="match.filament && sliced" class="oui-meta oui-truncate" data-sliced>{{ sliced }}</span>
        <span v-else-if="hint" class="sm oui-muted hint">{{ t("match.fallbackHint") }}</span>
      </span>
    </span>
    <span class="num g">
      <template v-if="g">{{ g }}</template>
      <template v-else><span class="gap">{{ t("a11y.unknown") }}</span></template>
    </span>
    <span class="price">
      <template v-if="match.pricePerKg !== null">
        <span class="num">{{ perKg(match.pricePerKg) }}</span>
        <span class="oui-meta" data-priced-by>{{ pricedByText(match) }}</span>
      </template>
      <span v-else class="sm bad">{{ t("plate.missingPrice") }}</span>
    </span>
    <span class="actions">
      <Button :ref="(c) => (anchor = elOf(c))" severity="secondary" size="small" type="button" aria-haspopup="dialog" :aria-expanded="open ? 'true' : 'false'" @click="open = !open">{{ t("match.change") }}</Button>
      <Button v-if="match.filament" text severity="secondary" type="button" class="icon-btn-sm" aria-haspopup="dialog" data-testid="filament-edit" :aria-label="t('channel.edit', { name })" :title="t('channel.edit', { name })" @click="editInQuote(match.filament)"><OuiIcon :icon="I.edit" :size="14" /></Button>
      <Button v-if="isChosen(match)" text severity="secondary" type="button" class="icon-btn-sm" data-testid="filament-reset" :aria-label="t('match.useGeneral')" :title="t('match.useGeneral')" @click="chooseFilament(match, null)"><UndoArrow /></Button>
    </span>
    <FilamentPicker :match="match" :open="open" :anchor="anchor" @close="open = false" />
  </div>
</template>

<style scoped>
.mrow { display: grid; grid-template-columns: 20px minmax(0, 1fr) auto auto auto; align-items: center; column-gap: 12px; padding: 6px 0; }
.mrow + .mrow { border-top: 1px solid var(--oui-border); }
.mrow:focus-visible { outline: 2px solid var(--oui-primary-mark); outline-offset: 2px; }
.who { display: flex; align-items: center; gap: 8px; min-width: 0; }
.names { display: flex; flex-direction: column; min-width: 0; }
.price { display: flex; flex-direction: column; align-items: flex-end; }
.g { text-align: right; }
.actions { display: inline-flex; align-items: center; }
.actions > * + * { margin-left: 4px; }
@media (max-width: 520px) {
  .mrow { grid-template-columns: 20px minmax(0, 1fr) auto; row-gap: 4px; }
  .price, .actions { grid-column: 2 / -1; align-items: baseline; flex-direction: row; }
  .price { column-gap: 8px; }
}
</style>
