<script setup lang="ts">
// One part of an opened row of the quote: its picture, what it costs, puts into the price and makes a day; and, to be changed, its
// markup, what a full plate takes of it and whether it is sold loose too. For the shop only.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed } from "vue";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { count } from "../../format";
import { t } from "../../i18n";
import { looseId, MAX_PIECES } from "../../state/items";
import { locale, setFullPlate } from "../../state/store";
import Stepper from "../base/Stepper.vue";
import { dailyView } from "./dailyView";
import Fig from "./Fig.vue";
import FigStrip from "./FigStrip.vue";
import ItemPhoto from "./ItemPhoto.vue";
import RowDaily from "./RowDaily.vue";
import RowMarkup from "./RowMarkup.vue";

/** `row`: the row it is in. `product`: the row is one; a loose part's own card already has its picture, markup and day. */
const props = defineProps<{ row: string; product: boolean; part: { key: string; units: number; shown: string; from: string; cost: string; share: string; loose: boolean; missing: boolean } }>();
defineEmits<{ loose: [] }>();
const full = computed(() => (props.part.missing ? undefined : dailyView(props.row, props.part.key)?.full));
</script>

<template>
  <li :data-part="part.key">
    <div class="sub" :class="{ wide: !full }" :role="product ? 'group' : undefined" :aria-label="product ? t('daily.rowOf', { name: part.shown }) : undefined" :data-daily="product ? part.key : undefined">
      <div class="sub-main">
        <OuiIcon class="sub-icon" :icon="I.box" />
        <div class="sub-who"><strong>{{ count(part.units, locale) }} × {{ part.shown }}</strong><span class="oui-meta">{{ part.from }}</span></div>
        <div v-if="product"><ItemPhoto :id="looseId(part.key)" :name="part.shown" /></div>
        <div class="sub-figs">
          <FigStrip><Fig cell="cost" strong :label="t('items.costEach')" :value="part.cost" /><Fig cell="share" strong :label="t('items.inPrice')" :value="part.share" /></FigStrip>
          <RowDaily v-if="full" :id="row" :product="product" :part="part.key" :bare="!product" />
        </div>
      </div>
      <div v-if="full" class="sub-side">
        <Button v-if="product" type="button" text severity="secondary" size="small" class="sub-loose" data-testid="item-also-loose" :aria-pressed="part.loose ? 'true' : 'false'" @click="$emit('loose')">
          <OuiIcon :icon="part.loose ? I.check : I.plus" :size="14" /><span>{{ t("items.alsoLoose") }}</span>
        </Button>
        <RowMarkup v-if="product" :id="row" product :part="part.key" />
        <div :title="t('daily.fullHelp')">
          <span class="sub-cap" aria-hidden="true">{{ t("daily.full") }}</span>
          <Stepper :model-value="full.now" :min="full.held" :max="Math.max(MAX_PIECES, full.held)" :label="t('daily.fullOf', { name: part.shown })" @update:model-value="(n) => setFullPlate(part.key, n)" />
          <p v-if="!product" class="oui-meta sub-help">{{ t("daily.fullHelp") }}</p>
        </div>
      </div>
    </div>
  </li>
</template>

<style scoped>
.sub { display: grid; grid-template-columns: minmax(0, 1fr) calc(var(--side) - var(--oui-s4)); padding: var(--oui-s4) 0; border: 1px solid var(--oui-border); border-radius: var(--oui-radius-xl); }
.sub.wide { grid-template-columns: minmax(0, 1fr); }
.sub-main { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: var(--oui-s3); align-content: start; padding-inline: var(--oui-s4); }
.sub-icon { margin-top: 2px; color: var(--oui-muted); }
.sub-who { min-width: 0; overflow-wrap: anywhere; }
.sub-who > strong { display: block; font-size: var(--oui-text-lg); font-weight: 650; }
.sub-who > .oui-meta { white-space: normal; }
.sub-figs { grid-column: 2 / -1; display: grid; gap: var(--oui-s3); }
.sub-figs :deep(dd:not(.fg-note)) { font-weight: 650; }
.sub-side { display: grid; gap: var(--oui-s3); align-content: start; padding-inline: var(--oui-s4); border-inline-start: 1px solid var(--oui-border); }
.sub-cap { display: block; min-height: 24px; font-size: var(--oui-text-sm); line-height: 24px; color: var(--oui-muted); }
.sub-help { margin-top: var(--oui-s1); font-size: var(--oui-text-xs); white-space: normal; }
.sub-loose.oui-btn { justify-self: start; max-width: 100%; height: auto; min-height: var(--oui-control-sm); gap: var(--oui-s1); padding: 3px var(--oui-s2); white-space: normal; text-align: start; color: var(--oui-text); background: var(--oui-raised); border: 1px solid var(--oui-border); border-radius: 999px; }
.sub-loose[aria-pressed="true"] > .oui-icon { color: var(--oui-primary-text); }
.sub-loose[aria-pressed="false"] { color: var(--oui-muted); }
@container items (max-width: 559px) {
  .sub, .sub.wide { grid-template-columns: minmax(0, 1fr); gap: var(--oui-s4); }
  .sub-side { grid-template-columns: repeat(2, minmax(0, 1fr)); border-inline-start: 0; }
  .sub-loose { grid-column: 1 / -1; }
}
</style>
