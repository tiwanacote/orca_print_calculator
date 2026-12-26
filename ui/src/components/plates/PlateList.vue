<script setup lang="ts">
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import ProgressBar from "@orca-plugins/ui-foundation/src/ui/ProgressBar.vue";
import { computed } from "vue";
import { duration, grams } from "../../format";
import { t } from "../../i18n";
import { plateGrams, plateSeconds } from "../../state/completeness";
import { derived, locale, patchDraft, result, setPlateControl, slotMatches, store } from "../../state/store";
import type { QuoteMode } from "../../state/types";
import art from "../../assets/calculator-quote.webp";
import { OuiEmpty, OuiIcon, OuiPanel } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import Segmented from "../base/Segmented.vue";
import Stepper from "../base/Stepper.vue";
import ImportButton from "./ImportButton.vue";
import { importState } from "./importFlow";
import ManualEntryDialog from "./ManualEntryDialog.vue";
import { openManualEntry } from "../../state/manual";
import PlateCard from "./PlateCard.vue";

const frozen = computed(() => !!store.draft.frozenPlates);
const plates = computed(() => store.draft.frozenPlates ?? store.plates);
const rows = computed(() => (result.value.ok ? result.value.plates : []));
const mode = computed(() => derived.value.mode);
const modes = computed(() => (["plate", "parts"] as QuoteMode[]).map((value) => ({ value, label: t(`mode.${value}`) })));
// by parts a plate counts once: how often it is printed follows from the ordered quantities
const ctl = (i: number) => { const c = store.draft.plates[i] ?? { include: true, copies: 1 }; return mode.value === "parts" ? { ...c, copies: 1 } : c; };
const included = computed(() => plates.value.filter((p) => ctl(p.index).include));
// An unknown time or weight makes the sum unknown (and says so), never a smaller number.
const sumOf = (each: (p: (typeof plates.value)[number]) => number | null): number | null => {
  const v = included.value.map((p) => [each(p), ctl(p.index).copies] as const);
  return v.some(([x]) => x === null) ? null : v.reduce((s, [x, c]) => s + (x ?? 0) * c, 0);
};
const totalSeconds = computed(() => sumOf(plateSeconds));
const totalGrams = computed(() => sumOf((p) => plateGrams(p, (slotMatches.value[p.index] ?? []).map((m) => m.slot.grams))));
const meta = computed(() => t("plates.meta", { plates: t("plates.count", { n: plates.value.length }), time: totalSeconds.value === null ? t("breakdown.unknown.time") : duration(totalSeconds.value, locale.value), grams: totalGrams.value === null ? t("breakdown.unknown.grams") : grams(totalGrams.value, locale.value) }));
const progress = computed(() => (importState.total ? Math.round((importState.loaded / importState.total) * 100) : 0));
const units = computed(() => t("plates.unitsPerSet", { n: store.draft.unitsPerSet, control: "\u0001" }).split("\u0001"));
</script>

<template>
  <OuiPanel class="plates" :icon="I.plate" tone="cobalt" flush :meta="plates.length ? meta : undefined" aria-labelledby="plates-title">
    <template #title><span id="plates-title" tabindex="-1" data-view-title>{{ t("plates.title") }}</span></template>
    <template v-if="plates.length" #actions>
      <Button severity="secondary" size="small" type="button" data-testid="manual-add" @click="openManualEntry()"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("plates.addManual") }}</span></Button>
    </template>
    <ProgressBar
      v-if="importState.phase !== 'idle'" class="bar" :mode="importState.phase === 'reading' ? 'determinate' : 'indeterminate'" :value="importState.phase === 'reading' ? progress : undefined" :show-value="false"
      :aria-label="importState.phase === 'reading' ? t('plates.importing', { name: importState.name, size: '' }) : t('plates.importParsing', { name: importState.name })"
    />
    <OuiEmpty v-if="plates.length === 0" :image="art" :title="store.host.projectName ? t('empty.plate.title') : t('empty.project.title')" :text="t('empty.plate.body')">
      <template #actions>
        <ImportButton />
        <Button severity="secondary" type="button" class="add-manual" data-testid="manual-add" @click="openManualEntry()"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("plates.addManual") }}</span></Button>
      </template>
    </OuiEmpty>
    <div v-if="plates.length" class="mode">
      <span class="oui-meta" aria-hidden="true">{{ t("mode.label") }}</span>
      <Segmented small data-testid="quote-mode" :model-value="mode" :options="modes" :label="t('mode.label')" @update:model-value="(v) => patchDraft({ mode: v })" />
    </div>
    <div v-if="plates.length" class="plate-list">
      <PlateCard
        v-for="p in plates" :key="p.index" :plate="p" :row="rows.find((r) => r.index === p.index) ?? null" :matches="slotMatches[p.index] ?? []"
        :include="ctl(p.index).include" :copies="ctl(p.index).copies" :stale="'stale' in p && p.stale" :frozen="frozen"
        @update:include="(v) => setPlateControl(p.index, { include: v })" @update:copies="(v) => setPlateControl(p.index, { copies: v })"
      />
    </div>
    <ManualEntryDialog />
    <template v-if="plates.length && mode === 'plate'" #footer>
      <p class="units">
        <span>{{ units[0] }}</span>
        <Stepper :model-value="store.draft.unitsPerSet" :min="1" :max="999" :label="t('field.unitsPerSet')" @update:model-value="(v) => patchDraft({ unitsPerSet: v })" />
        <span>{{ units[1] }}</span>
      </p>
    </template>
  </OuiPanel>
</template>

<style scoped>
.plates :deep(.bar) { height: 4px; border-radius: 0; }
.mode { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oui-s2); padding: var(--oui-s2) var(--oui-s4); border-bottom: 1px solid var(--oui-border); }
.plate-list { container: plates / inline-size; }
.plate-list > :deep(.card + .card) { border-top: 1px solid var(--oui-border); }
.add-manual { gap: 6px; }
.units { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oui-s2); }
</style>
