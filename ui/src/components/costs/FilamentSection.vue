<script setup lang="ts">
// Filament, the first row of the Costs panel: the largest cost of a piece. It opens to the general cost per kg of this quote and the
// filaments on its plates, each with what a kg costs; the weights are the plates' own.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed } from "vue";
import { grams, safeColor } from "../../format";
import { t } from "../../i18n";
import { filamentByKey } from "../../state/filaments";
import { currency, derived, digits, locale, result, store } from "../../state/store";
import type { OverridableKey, SlotMatchView } from "../../state/types";
import { OuiIcon, OuiSwatch } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import MoneyField from "../base/MoneyField.vue";
import Section from "../base/Section.vue";
import { requestPick } from "../plates/pickRequest";
import { chipLabel, filamentText, perKg, presetName, pricedByText } from "../plates/slots";
import { editInQuote } from "../settings/filamentOps";
import { UNIT } from "../settings/units";
import { foreignCurrency, hasOverride, saveSectionDefaults, sectionAmount, useDefault, useOpen } from "./shared";

const KEYS: OverridableKey[] = ["filamentPerKgMinor"];
const general = useDefault("filamentPerKgMinor");
const { open, set: setOpen } = useOpen("filament", () => false);
const amount = computed(() => sectionAmount("filament"));
const summary = computed(() => {
  const r = result.value;
  if (!r.ok) return "—";
  const kinds = t("summary.filament.kinds", { n: r.materials.length });
  // a weight only when one run is one piece and every weight is known: anything else would not be the weight of a piece
  const i = derived.value.quoteInput;
  const perPiece = i.mode !== "items" && (i.unitsPerSet ?? 1) === 1 && !amount.value.partial && amount.value.amount !== null;
  return perPiece ? `${grams(r.materials.reduce((s, m) => s + m.gramsMg, 0) / 1000, locale.value)} · ${kinds}` : kinds;
});
/** What the quote's plates print with, each once: a chosen filament, or the preset and color it was sliced with. */
const used = computed(() => {
  const rows = new Map<string, SlotMatchView>(), { charged, slotMatches } = derived.value;
  for (const m of Object.values(slotMatches).flat()) {
    const key = m.filament ? `f:${m.filament.key}` : `s:${m.slot.preset}|${m.slot.color ?? ""}|${m.key}`;
    if (charged.has(m.plateIndex) && !rows.has(key)) rows.set(key, m);
  }
  return [...rows].map(([key, m]) => ({ key, m, name: m.filament ? filamentText(m.filament) : presetName(m.slot.preset) || chipLabel(m), own: !!m.filament && !store.draft.frozenPlates && !!filamentByKey({ settings: { ...store.settings, filaments: [] }, draft: store.draft }, m.filament.key) }));
});
</script>

<template>
  <Section id="filament" help="filament" :icon="I.spool" tone="magenta" :amount="amount.amount" :partial="amount.partial" :title="t('line.filament')" :summary="summary" :open="open" :overridden="hasOverride(KEYS)" @update:open="setOpen">
    <div class="form-grid">
      <MoneyField
        id="field-filamentPerKgMinor" :model-value="general.value.value" :label="t('filament.general')" :digits="digits" :currency="currency" :step="10 ** digits" :unit="UNIT.kg" nullable :helper="t('filament.generalHelp')"
        :default-value="general.base.value" @update:model-value="(v) => general.set(v || null)" @reset="general.reset"
      />
    </div>
    <ul v-if="used.length" class="used" :aria-label="t('filament.used')">
      <li v-for="u in used" :key="u.key" data-used-filament>
        <OuiSwatch :color="safeColor(u.m.filament?.color) ?? safeColor(u.m.slot.color)" :size="16" />
        <span class="nm">{{ u.name }} <span v-if="u.own" class="oui-chip">{{ t("filament.quoteOnly") }}</span></span>
        <span class="pr"><template v-if="u.m.pricePerKg !== null"><span class="num">{{ perKg(u.m.pricePerKg) }}</span><span class="oui-meta">{{ pricedByText(u.m) }}</span></template><span v-else class="sm bad">{{ t("match.source.none") }}</span></span>
        <Button v-if="u.m.filament" severity="secondary" size="small" type="button" aria-haspopup="dialog" :aria-label="t('channel.edit', { name: u.name })" @click="editInQuote(u.m.filament)"><OuiIcon :icon="I.edit" :size="14" /><span>{{ t("manual.edit") }}</span></Button>
        <Button v-else severity="secondary" size="small" type="button" @click="requestPick(u.m.plateIndex, u.m.slot.n)">{{ t("filament.choose") }}</Button>
      </li>
    </ul>
    <div v-if="hasOverride(KEYS) && !foreignCurrency" class="foot hairline"><Button text type="button" @click="saveSectionDefaults(KEYS)">{{ t("section.saveDefaults") }}</Button></div>
  </Section>
</template>

<style scoped>
.used { list-style: none; margin: var(--oui-s3) 0 0; padding: 0; }
.used li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: var(--oui-s2) var(--oui-s3); padding: var(--oui-s2) 0; border-top: 1px solid var(--oui-border); }
.nm { min-width: 0; overflow-wrap: anywhere; }
.pr { display: grid; justify-items: end; }
.foot { margin-top: var(--oui-s3); padding-top: var(--oui-s2); }
</style>
