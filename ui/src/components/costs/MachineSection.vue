<script setup lang="ts">
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
// Machine and energy (docs/ux.md §5.3). The fields of a printer save to the shop's list; the rest are overridable defaults. A quote
// whose plates were printed on several printers shows each of them with its plates.
import { computed } from "vue";
import { intlLocale, t } from "../../i18n";
import { money, watts } from "../../format";
import { currency, derived, digits, store } from "../../state/store";
import { COLD_BED_BP_MAX, COLD_BED_MAX, hasWear, machineOf, savedMachine, type PlatePower, type PlatePrinter } from "../../state/printers";
import type { OverridableKey } from "../../state/types";
import MoneyField from "../base/MoneyField.vue";
import NumberField from "../base/NumberField.vue";
import PercentField from "../base/PercentField.vue";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { addPrinter } from "../settings/printerOps";
import Section from "../base/Section.vue";
import FrozenNote from "./FrozenNote.vue";
import { unknownLines } from "../price/unknownLines";
import { foreignCurrency, energyText, energyUnits, maxEnergyUnits, hasOverride, hasProblem, patchPrinter, perPiece, sectionAmount, saveSectionDefaults, smallStep, useDefault, useOpen } from "./shared";

const KEYS: OverridableKey[] = ["energyPerKwh", "maintenancePerHourMinor", "fixedPerPrintHourMinor", "failureBp"];
const energy = useDefault("energyPerKwh");
const maint = useDefault("maintenancePerHourMinor");
const fixed = useDefault("fixedPerPrintHourMinor");
const failure = useDefault("failureBp");

const { open, set: setOpen } = useOpen("machine", () => store.settings.onboarded && store.settings.defaults.energyPerKwh === null);
// An open saved quote shows (read-only) the printers it was priced with, not today's profiles.
const frozen = computed(() => !!store.draft.frozenInput);
const locked = computed(() => frozen.value || (!!store.draft.applied && foreignCurrency.value));
/** The printers of the plates in the quote (the one selected in OrcaSlicer while there are none), each with its plates. */
const printers = computed(() => {
  const { quoteInput, printers: on, printer } = derived.value;
  type Row = { p: PlatePrinter; plates: number[]; used: Map<string, { power: PlatePower; plates: number[] }> };
  const out = new Map<string, Row>();
  for (const { index } of quoteInput.plates.filter((x) => x.include)) {
    const p = on[index];
    if (!p) continue;
    const key = p.id !== null && !frozen.value ? p.id : `${p.name} ${JSON.stringify(machineOf(p))}`;
    const row: Row = out.get(key) ?? { p, plates: [], used: new Map() }, power = JSON.stringify(p.power);
    row.plates.push(index + 1);
    row.used.set(power, { power: p.power, plates: [...(row.used.get(power)?.plates ?? []), index + 1] });
    out.set(key, row);
  }
  if (!out.size) out.set("", { p: printer, plates: [], used: new Map() });
  return [...out].map(([key, x]) => ({ key, ...x }));
});
const several = computed(() => printers.value.length > 1);
/** The price field a "Set" shortcut goes to: the first printer whose wear is not counted. */
const priceField = computed(() => { const own = printers.value.filter((x) => frozen.value || x.p.id !== null); return (own.find((x) => !hasWear(machineOf(x.p))) ?? own[0])?.key; });
const onPlates = (plates: number[]): string => (plates.length === 1 ? t("plate.title", { n: plates[0]! }) : `${t("plates.title")} ${plates.join(", ")}`);
/** The power the plugin took for each plate and why, for a printer that has more than one to choose from. */
const powerUsed = ({ p, used }: (typeof printers.value)[number]): string | null => {
  if (frozen.value || !used.size || (p.hotWatts === null && !p.coldBedBp)) return null;
  const why = (x: PlatePower): string => [...x.materials, ...(x.cold ? [t("machine.coldBed")] : [])].join(", ");
  return `${t("machine.powerUsed")}: ${[...used.values()].map((x) => `${onPlates(x.plates)}, ${watts(x.power.watts, intlLocale())}${why(x.power) ? ` (${why(x.power)})` : ""}`).join(" · ")}`;
};
const step = computed(() => 10 ** digits.value);
const e = computed(() => ({ digits: digits.value + 2 }));

const summary = computed(() => {
  const loc = intlLocale();
  const m = (n: number) => money(n, currency.value, loc);
  const parts: string[] = [];
  const en = perPiece("energy");
  const mc = perPiece("depreciation", "maintenance", "fixed");
  const fl = perPiece("failure");
  if (en === null || mc === null || fl === null) return "—"; // nothing to price yet: a dash, like the unknown value elsewhere
  // an unknown line is a dash with a reason, never silently left out (that would read as a cost of zero)
  const unk = unknownLines(derived.value);
  const part = ` (${t("price.partial")})`;
  if (unk.energy) parts.push(t("summary.machine.energy", { energy: "—" }));
  else if (en) parts.push(t("summary.machine.energy", { energy: m(en) }));
  if (unk.depreciation || unk.maintenance || unk.fixed) parts.push(t("summary.machine.machine", { machine: mc ? m(mc) + part : "—" }));
  else if (mc) parts.push(t("summary.machine.machine", { machine: m(mc) }));
  if (fl) parts.push(t("summary.machine.failure", { failure: m(fl) }));
  return parts.length ? parts.join(" · ") : t("section.notCounted");
});
const amount = computed(() => sectionAmount("energy", "depreciation", "maintenance", "fixed", "failure"));
</script>

<template>
  <Section id="machine" help="machine" :icon="I.zap" tone="orange" :amount="amount.amount" :partial="amount.partial" :title="t('section.machine')" :summary="summary" :open="open" :overridden="hasOverride(KEYS)" :invalid="hasProblem('costs')" @update:open="setOpen">
    <div class="form-grid">
      <FrozenNote v-if="frozen || printers.some((x) => x.p.name)" class="wide" />
      <template v-for="{ key, p, plates, used } in printers" :key="key">
        <h4 v-if="several" class="wide ph oui-strong" data-machine-printer><OuiIcon :icon="I.printer" :size="14" /><span>{{ p.name || t("header.noPrinter") }}</span><span class="oui-meta">{{ onPlates(plates) }}</span></h4>
        <template v-if="p.id !== null || frozen">
          <NumberField
            :model-value="p.watts" :label="t(frozen ? 'printer.power' : 'field.watts')" :scale="1" :step="10" :min="1" :max="5000" unit="W" :helper="frozen ? undefined : t('field.savedFor', { model: p.name })" :readonly="locked"
            @update:model-value="(v) => v !== null && !locked && patchPrinter(p.id!, { watts: v }, true)"
          />
          <template v-if="!frozen">
            <NumberField
              :model-value="p.hotWatts" :label="t('field.hotWatts')" :scale="1" :step="10" :min="1" :max="5000" unit="W" nullable :helper="p.hotWatts === null ? t('field.hotWattsHelp') : t('field.savedFor', { model: p.name })" :readonly="locked"
              @update:model-value="(v) => !locked && patchPrinter(p.id!, { hotWatts: v }, true)"
            />
            <PercentField
              class="cold" :model-value="p.coldBedBp || null" :label="t('field.coldBed')" :max="COLD_BED_BP_MAX" nullable :helper="t('field.coldBedHelp', { max: COLD_BED_MAX })" :readonly="locked"
              @update:model-value="(v) => !locked && patchPrinter(p.id!, { coldBedBp: v }, true)"
            />
            <p v-if="powerUsed({ key, p, plates, used })" class="wide sm oui-muted nomodel" data-power-used>{{ powerUsed({ key, p, plates, used }) }}</p>
          </template>
          <MoneyField
            :id="key === priceField ? 'field-acquisitionMinor' : undefined" :model-value="p.acquisitionMinor" :label="t('field.printerPrice')" :digits="digits" :currency="currency" :step="step" :max="1e9 * step" nullable :helper="frozen ? undefined : t('field.savedFor', { model: p.name })" :readonly="locked || foreignCurrency"
            @update:model-value="(v) => !locked && !foreignCurrency && patchPrinter(p.id!, { acquisitionMinor: savedMachine(v) }, true)"
          />
          <NumberField
            :model-value="p.lifetimeHours" :label="t('field.lifetime')" :scale="1" :step="100" :max="200000" unit="h" nullable :helper="frozen ? undefined : t('field.savedFor', { model: p.name })" :readonly="locked"
            @update:model-value="(v) => !locked && patchPrinter(p.id!, { lifetimeHours: savedMachine(v) }, true)"
          />
        </template>
        <div v-else-if="p.model" class="wide unl sm" data-machine-unlisted>
          <span class="oui-muted">{{ t("printers.unlistedNote", { model: p.model, watts: watts(p.watts, intlLocale()) }) }}</span>
          <Button v-if="!locked" severity="secondary" size="small" type="button" @click="addPrinter(p.model, true)"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("printers.addToList") }}</span></Button>
        </div>
        <p v-else class="wide sm oui-muted nomodel">{{ t("header.noPrinter") }}</p>
      </template>
      <MoneyField
        id="field-energyPerKwh" :model-value="energyUnits(energy.value.value, digits)" :label="t('field.energy')" :digits="e.digits" :currency="currency" :step="step" :max="maxEnergyUnits(digits)" unit="/kWh" nullable
        :default-value="energyUnits(energy.base.value, digits)" :helper="energy.value.value === null ? undefined : t('field.energyHelp')"
        @update:model-value="(v) => energy.set(energyText(v, digits))" @reset="energy.reset"
      />
      <MoneyField
        :model-value="maint.value.value" :label="t('field.maintenance')" :digits="digits" :currency="currency" :step="smallStep(digits)" unit="/h"
        :default-value="maint.base.value" @update:model-value="(v) => maint.set(v ?? 0)" @reset="maint.reset"
      />
      <MoneyField
        :model-value="fixed.value.value" :label="t('field.fixedPerHour')" :digits="digits" :currency="currency" :step="smallStep(digits)" unit="/h"
        :default-value="fixed.base.value" :helper="t('field.fixedPerHourHelp')" @update:model-value="(v) => fixed.set(v ?? 0)" @reset="fixed.reset"
      />
      <PercentField
        :model-value="failure.value.value" :label="t('field.failure')" :max="9500" :default-value="failure.base.value"
        @update:model-value="(v) => failure.set(v ?? 0)" @reset="failure.reset"
      />
    </div>
    <div v-if="hasOverride(KEYS) && !foreignCurrency" class="foot hairline"><Button text type="button" @click="saveSectionDefaults(KEYS)">{{ t("section.saveDefaults") }}</Button></div>
  </Section>
</template>

<style scoped>
.nomodel { margin: 0; }
.ph { display: flex; align-items: center; gap: 6px; margin: var(--oui-s2) 0 0; }
.unl { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--oui-s2); }
.wide { grid-column: 1 / -1; }
.cold { grid-column: span 2; } /* its label is a sentence */
.foot { margin-top: var(--oui-s3); padding-top: var(--oui-s2); }
</style>
