<script setup lang="ts">
// The parts of a quote by parts, one row each: price, ordered quantity, profit, and both for the whole quantity. The name and the
// quantity are typed here. Under each name, small: how many one print makes and what an hour of printing sells for and earns.
import InputText from "@orca-plugins/ui-foundation/src/ui/InputText.vue";
import { computed, ref } from "vue";
import { OuiPanel } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { mulDivRound } from "../../engine/costs";
import type { ChannelOk } from "../../engine/quote";
import { count } from "../../format";
import { t } from "../../i18n";
import { isOwn, PART_NAME_MAX } from "../../state/parts";
import { derived, locale, result, setPart } from "../../state/store";
import Stepper from "../base/Stepper.vue";
import { m, missingCount, orderedCount, pct, priced, signed } from "./priceState";
import SparesCheck from "./SparesCheck.vue";

const rows = computed(() => {
  const d = derived.value, r = result.value;
  // while nothing can be priced the parts stay on screen: the quantity to correct may be here
  const on = new Set(d.quoteInput.plates.filter((p) => p.include).flatMap((p) => (p.parts ?? []).map((x) => x.key)));
  return (d.quoteInput.parts ?? []).filter((p) => on.has(p.key)).map((p) => {
    const row = r.ok ? r.parts?.find((x) => x.key === p.key) : undefined;
    const ch = row?.channels.find((c) => c.id === d.selectedChannelId);
    const ok: ChannelOk | null = ch?.ok ? ch : null;
    const plate = isOwn(p.key) ? t("plate.title", { n: Number(p.key.slice(6)) + 1 }) : "";
    return { ...p, shown: p.name || plate, row, ok, notes: row ? notesOf(row, ok) : [] };
  });
});
type Row = NonNullable<Extract<typeof result.value, { ok: true }>["parts"]>[number];
type Note = { text: string; title?: string };
function notesOf(p: Row, ch: ChannelOk | null): Note[] {
  const n = count(p.perRun, locale.value);
  const out: Note[] = [{ text: p.plates.length > 1 ? t("parts.onPlates", { n, plates: p.plates.map((i) => i + 1).join(", ") }) : t("parts.perPlate", { n }) }];
  if (ch && p.printSeconds > 0) {
    const sale = m(mulDivRound(ch.orderTotal, 3600, p.printSeconds));
    out.push({ text: t("parts.saleHour", { amount: sale }), title: t("tile.perHour", { amount: sale }) });
    if (ch.profitPerPrintHour !== null) out.push({ text: t("parts.profitHour", { amount: signed(ch.profitPerPrintHour) }), title: t("tile.perHour", { amount: signed(ch.profitPerPrintHour) }) });
  }
  if (ch?.flags.discounted) out.push({ text: `${t("batch.discount")} ${pct(ch.effectiveDiscountBp)}` });
  return out;
}
// What is being typed stays as typed (an empty name is the detected one again, a space at the end is not cut) until the field is left.
const typing = ref<{ key: string; text: string } | null>(null);
function rename(key: string, e: Event): void {
  const text = (e.target as HTMLInputElement).value;
  typing.value = { key, text };
  setPart(key, { name: text });
}
</script>

<template>
  <OuiPanel class="parts" :icon="I.layers" tone="lime" flush :title="t('parts.title')">
    <div class="box">
      <table class="oui-table pt" role="table" :aria-label="t('parts.title')">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">{{ t("parts.name") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.priceEach") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.ordered") }}</th>
            <th role="columnheader" scope="col" class="oui-num">{{ t("parts.profitEach") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.total") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.totalProfit") }}</th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-for="p in rows" :key="p.key" role="row" :data-part="p.key">
            <td role="cell" class="who">
              <InputText
                type="text" autocomplete="off" spellcheck="false" class="nm" data-part-name :maxlength="PART_NAME_MAX" :aria-label="t('parts.rename', { name: p.shown })" :placeholder="p.shown"
                :model-value="typing?.key === p.key ? typing.text : p.name" @input="rename(p.key, $event)" @blur="typing = null"
              />
              <p class="oui-meta num small"><template v-for="(n, i) in p.notes" :key="n.text"><span v-if="i" aria-hidden="true"> · </span><span :title="n.title">{{ n.text }}</span></template></p>
            </td>
            <td role="cell" class="oui-num num" data-cell="price"><span class="cap" aria-hidden="true">{{ t("parts.priceEach") }}</span><span>{{ p.ok ? m(p.ok.price) : "—" }}</span></td>
            <td role="cell" class="oui-num qty"><span class="cap" aria-hidden="true">{{ t("parts.ordered") }}</span><Stepper :model-value="p.quantity" :min="1" :max="100000" :label="t('parts.quantity', { name: p.shown })" @update:model-value="(v) => setPart(p.key, { quantity: v })" /></td>
            <td role="cell" class="oui-num num" data-cell="profit" :class="{ bad: p.ok && p.ok.profit < 0 }"><span class="cap" aria-hidden="true">{{ t("parts.profitEach") }}</span><span>{{ p.ok ? signed(p.ok.profit) : "—" }}</span></td>
            <td role="cell" class="oui-num num" data-cell="total"><span class="cap" aria-hidden="true">{{ t("parts.total") }}</span><strong>{{ p.ok ? m(p.ok.orderTotal) : "—" }}</strong></td>
            <td role="cell" class="oui-num num" data-cell="totalProfit" :class="{ bad: p.ok && p.ok.orderProfit < 0 }"><span class="cap" aria-hidden="true">{{ t("parts.totalProfit") }}</span><span>{{ p.ok ? signed(p.ok.orderProfit) : "—" }}</span></td>
          </tr>
        </tbody>
        <tfoot v-if="priced" role="rowgroup">
          <tr role="row" data-part-total>
            <th role="rowheader" scope="row" class="who">{{ t("parts.order") }} <span v-if="missingCount" class="oui-chip" data-tone="warn">{{ t("price.partial") }}</span></th>
            <td role="cell" class="skip" /><td role="cell" class="oui-num num" data-cell="count"><span class="cap" aria-hidden="true">{{ t("parts.ordered") }}</span><span>{{ count(orderedCount, locale) }}</span></td><td role="cell" class="skip" />
            <td role="cell" class="oui-num num" data-cell="total"><span class="cap" aria-hidden="true">{{ t("parts.total") }}</span><strong>{{ m(priced.orderTotal) }}</strong></td>
            <td role="cell" class="oui-num num" data-cell="totalProfit" :class="{ bad: priced.orderProfit < 0 }"><span class="cap" aria-hidden="true">{{ t("parts.totalProfit") }}</span><strong>{{ signed(priced.orderProfit) }}</strong></td>
          </tr>
        </tfoot>
      </table>
    </div>
    <template #footer><SparesCheck /></template>
  </OuiPanel>
</template>

<style scoped>
.box { container: parts / inline-size; }
.pt { width: 100%; }
.pt td, .pt th { vertical-align: middle; }
.who { width: 34%; min-width: 0; }
.nm { width: 100%; font-weight: 600; }
.small { margin-top: 2px; font-size: var(--oui-text-xs); white-space: normal; }
.cap { display: none; }
.bad { color: var(--oui-danger); }
tfoot th, tfoot td { border-top: 1px solid var(--oui-border); background: var(--oui-inset); }
tfoot th { text-align: start; }
/* too narrow for six columns: the name takes a line, the figures sit under it with their own captions (the roles keep the table a table) */
@container parts (max-width: 719px) {
  .pt, .pt tbody, .pt tfoot { display: block; }
  .pt thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .pt tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--oui-s2) var(--oui-s3); padding: var(--oui-s3) var(--oui-s4); }
  .pt tr + tr, .pt tfoot { border-top: 1px solid var(--oui-border); }
  .pt td, .pt th { display: block; width: auto; height: auto; padding: 0; border: 0; background: none; text-align: start; }
  .pt tfoot { background: var(--oui-inset); }
  .who { grid-column: 1 / -1; }
  .pt .skip { display: none; }
  .cap { display: block; font-size: var(--oui-text-xs); color: var(--oui-muted); }
}
@container parts (max-width: 439px) { .pt tr { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
