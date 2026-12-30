<script setup lang="ts">
// The printer selected in OrcaSlicer, with its power in a popover: with materials like PLA and with those like ABS (docs/ux.md §5.3). The power saves to the shop's list;
// "Use suggested" clears it. A printer that is not in the list shows the suggested power and the button that adds it.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed, ref } from "vue";
import { intlLocale, t } from "../i18n";
import { wattsOf } from "../format";
import type { PlatePrinter } from "../state/printers";
import { elOf } from "./base/el";
import { OuiIcon, OuiStatus } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import NumberField from "./base/NumberField.vue";
import Popover from "./base/Popover.vue";
import { gotoSettings, patchPrinter } from "./costs/shared";
import { addPrinter } from "./settings/printerOps";

const props = defineProps<{ printer: PlatePrinter }>();
const estimated = computed(() => props.printer.source === "match" && props.printer.match.estimated);
const open = ref(false);
const anchor = ref<HTMLElement | null>(null);
const match = computed(() => props.printer.match);
const wattText = computed(() => wattsOf(props.printer, intlLocale()));
const close = () => { open.value = false; };
const save = (v: number | null) => { if (v !== null && props.printer.id !== null) patchPrinter(props.printer.id, { watts: v }); };
const saveHot = (v: number | null) => { if (props.printer.id !== null) patchPrinter(props.printer.id, { hotWatts: v }); };
const useSuggested = () => { if (props.printer.id !== null) patchPrinter(props.printer.id, { watts: null }); };
const more = () => { close(); gotoSettings("settings-printers"); };
</script>

<template>
  <span v-if="!printer.name" class="chip none">{{ t("header.noPrinter") }}</span>
  <template v-else>
    <Button :ref="(c) => (anchor = elOf(c))" severity="secondary" text size="small" type="button" class="chip" :aria-label="`${printer.name}, ${wattText}${estimated ? `, ${t('printer.estimatedPower')}` : ''}`"
      :title="printer.name" aria-haspopup="dialog" :aria-expanded="open" @click="open = !open">
      <OuiIcon :icon="I.printer" :size="14" />
      <span class="model oui-truncate">{{ printer.name }}</span>
      <span class="w num"><span aria-hidden="true">· </span>{{ wattText }}</span>
    </Button>
    <OuiStatus v-if="estimated" class="est" state="warn">{{ t("printer.estimatedPower") }}</OuiStatus>
    <Popover :open="open" :anchor="anchor" :label="t('printer.power')" @close="close">
      <div class="pc">
        <NumberField v-if="printer.id !== null" :model-value="printer.watts" :label="t('field.watts')" :scale="1" :step="10" :min="1" :max="5000" unit="W" :helper="t('printer.powerHelp')" required @update:model-value="save" />
        <p v-else class="unl">{{ t("printers.unlistedNote", { model: printer.name, watts: wattText }) }}</p>
        <div class="oui-row sugg">
          <p class="oui-meta">{{ t("printer.suggested", { watts: match.watts, how: t(`printer.how.${match.how}`) }) }}</p>
          <Button v-if="printer.id !== null && printer.source === 'saved'" severity="secondary" size="small" type="button" @click="useSuggested">{{ t("printer.useSuggested") }}</Button>
        </div>
        <NumberField v-if="printer.id !== null" class="hot" :model-value="printer.hotWatts" :label="t('field.hotWatts')" :scale="1" :step="10" :min="1" :max="5000" unit="W" nullable :helper="t('field.hotWattsHelp')" @update:model-value="saveHot" />
        <div class="oui-row acts">
          <Button v-if="printer.id === null" severity="secondary" type="button" data-testid="chip-add-printer" @click="addPrinter(printer.model ?? '')"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("printers.addToList") }}</span></Button>
          <Button text severity="secondary" type="button" @click="more">{{ t("printer.moreSettings") }}</Button>
        </div>
      </div>
    </Popover>
  </template>
</template>

<style scoped>
.chip { flex: 0 1 auto; min-width: 0; gap: 6px; padding-inline: 6px; }
.chip.none { padding: 0 4px; }
.model { flex: 0 1 auto; min-width: 3ch; } /* never shrinks to nothing: at least the start of the model shows */
.w { flex: none; }
.sugg { margin-top: var(--oui-s2); justify-content: space-between; }
.sugg p { margin: 0; }
.hot { margin-top: var(--oui-s3); }
.unl { margin: 0; max-width: 36ch; white-space: normal; }
.acts { margin-top: var(--oui-s2); justify-content: space-between; }
/* the full text (model, watts, estimated) stays in the button's accessible name; what is drawn gives way to the tabs */
@container oui-appbar (max-width: 1439px) { .est { display: none; } }
</style>
