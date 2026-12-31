<script setup lang="ts">
// What is being quoted, one row each: a product (parts from any plate, with how many of each it takes) or a loose part. The name and
// the ordered quantity are typed here. Under it, its own markup and what it makes a day on one printer (RowDaily.vue). A row opens to
// show what each of its parts costs and makes: that is for the shop, the customer's sheet only has the row. Below, the parts of the
// plates that no row takes, so that nothing is left out unseen.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import InputText from "@orca-plugins/ui-foundation/src/ui/InputText.vue";
import { computed, nextTick, ref } from "vue";
import { OuiConfirm, OuiIcon, OuiPanel, showToast } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { splitLargestRemainder } from "../../engine/quoteCosts";
import type { ChannelOk, ItemRow } from "../../engine/quote";
import { count } from "../../format";
import { t } from "../../i18n";
import { itemLabels, partName } from "../../itemLabels";
import { inThisDraft } from "../../state/draftUndo";
import { stable } from "../../state/dirty";
import { ITEM_NAME_MAX, looseId, type QuoteRow } from "../../state/items";
import { openProduct } from "../../state/productDialog";
import { breakProduct, derived, locale, patchDraft, quoteItems, quotePart, result, setRow, store, unquotePart } from "../../state/store";
import Stepper from "../base/Stepper.vue";
import { elOf } from "../base/el";
import { m, missingCount, orderedCount, pct, priced, signed } from "./priceState";
import { extraIcon, partIcon, productIcon } from "./itemIcons";
import ItemPhoto from "./ItemPhoto.vue";
import ProductDialog from "./ProductDialog.vue";
import RowDaily from "./RowDaily.vue";
import { priceWeights } from "./dailyView";

const labels = computed(() => itemLabels(quoteItems.value.rows, store.draft.title));
/** The rows that show what is in their price. */
const open = ref<Record<string, boolean>>({});
const rows = computed(() => quoteItems.value.rows.map((r) => {
  const row = result.value.ok ? result.value.items?.find((x) => x.id === r.id) : undefined;
  const ch = row?.channels.find((c) => c.id === derived.value.selectedChannelId);
  const ok = ch?.ok ? ch : null;
  const opens = r.product || !!row; // a loose part has something to tell once it has a cost
  return { ...r, shown: labels.value.get(r.id)!, row, ok, opens, opened: opens && !!open.value[r.id], notes: notesOf(r, row, ok), missing: r.parts.filter((p) => p.missing).map((p) => p.name || "—") };
}));
const plateList = (plates: readonly number[]): string => plates.map((i) => i + 1).join(", ");
function notesOf(r: QuoteRow, row: ItemRow | undefined, ch: ChannelOk | null): string[] {
  const out: string[] = [];
  const p = row?.parts[0];
  if (r.product) out.push(r.parts.map((x) => `${count(x.units, locale.value)}\u00a0×\u00a0${partName(x)}`).join(" + ")); // a line never ends between a number and its part
  else {
    const n = p ? count(p.perRun, locale.value) : "";
    out.push(t("items.loose"));
    if (p) out.push(p.plates.length > 1 ? t("parts.onPlates", { n, plates: plateList(p.plates) }) : t("parts.perPlate", { n }));
  }
  if (ch?.flags.discounted) out.push(`${t("batch.discount")} ${pct(ch.effectiveDiscountBp)}`);
  return out;
}

const looseKeys = computed(() => new Set(quoteItems.value.rows.filter((r) => !r.product).map((r) => r.parts[0]!.key)));
const qty = (e3: number): string => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 3 }).format(e3 / 1000);
/** The order's own costs keep the icon of their section under Costs. */
const LOOK = { extras: { icon: extraIcon, tone: "violet" }, orderExtras: { icon: extraIcon, tone: "violet" }, setup: { icon: I.hand, tone: "sky" }, shipping: { icon: I.truck, tone: "cobalt" } } as const;
/** What each part of a row costs and puts into its price, and then what is not a part: each extra it pays for and the order's own costs. */
function detailOf(r: (typeof rows.value)[number]) {
  const others = r.row?.others ?? [];
  const shares = r.row && r.ok ? splitLargestRemainder(r.ok.price, priceWeights(r.row)) : null;
  return {
    parts: r.parts.map((p, k) => {
      const c = r.row?.parts.find((x) => x.key === p.key);
      return { ...p, shown: partName(p), from: !p.plates.length ? t("product.gone") : p.plates.length > 1 ? `${t("plates.title")}: ${plateList(p.plates)}` : t("items.onPlate", { n: plateList(p.plates) }), cost: c ? m(c.cost) : "—", share: shares ? m(shares[k]!) : "—", loose: looseKeys.value.has(p.key) };
    }),
    others: others.map((o, k) => {
      const e = o.key === undefined ? undefined : derived.value.quoteInput.extras.find((x) => x.key === o.key);
      const line = result.value.ok ? result.value.lines.find((l) => l.id === o.id) : undefined;
      return {
        id: o.key ?? o.id, ...LOOK[o.id as keyof typeof LOOK], shown: e ? `${qty(e.qtyE3)} × ${e.label.trim() || t("extras.add")}` : t(`line.${o.id}` as "line.setup"), note: o.id === "extras" ? t("extras.add") : t("extra.per.order"),
        cost: m(e ? e.unitMinor : line?.perOrder ?? 0), share: shares ? m(shares[r.row!.parts.length + k]!) : "—",
      };
    }),
  };
}

// What is being typed stays as typed (an empty name is the row's own one again, a space at the end is not cut) until the field is left.
const typing = ref<{ id: string; text: string } | null>(null);
function rename(id: string, e: Event): void {
  const text = (e.target as HTMLInputElement).value;
  typing.value = { id, text };
  setRow(id, { name: text });
}

const addBtn = ref<HTMLElement | null>(null);
/** Take a row away. The rows only go back while nothing else changed them since. */
function drop(r: { id: string; product: boolean; shown: string }): void {
  const kept = () => ({ rows: store.draft.rows, out: store.draft.out, details: store.draft.details });
  const before = kept();
  if (r.product) breakProduct(r.id); else unquotePart(r.id);
  const now = stable(kept());
  showToast({
    title: t(r.product ? "items.splitDone" : "items.removed", { name: r.shown }),
    action: { label: t("common.undo"), run: inThisDraft(() => {
      if (stable(kept()) === now) patchDraft(before); else showToast({ title: t("draft.undoStale") });
    }) },
  });
}
/** The focused button went away with its row: "New product" takes over. */
const refocus = (): void => { if (document.activeElement === document.body) addBtn.value?.focus(); };
async function remove(r: { id: string; product: boolean; shown: string }): Promise<void> {
  drop(r);
  await nextTick();
  refocus();
}
// Breaking a product up asks first. `split` stays while the dialog fades out, so its title does not go blank.
const split = ref<{ id: string; product: boolean; shown: string } | null>(null);
const asking = ref(false);
function ask(r: { id: string; product: boolean; shown: string }): void { split.value = r; asking.value = true; }
function breakUp(): void {
  asking.value = false;
  if (split.value && rows.value.some((r) => r.id === split.value!.id)) drop(split.value); // a new slice may have taken it away meanwhile
}
const addAll = (): void => { for (const p of quoteItems.value.unquoted) quotePart(p.key); };
</script>

<template>
  <OuiPanel class="items" :icon="I.receipt" tone="lime" flush :title="t('items.title')">
    <template #actions>
      <Button :ref="(c) => (addBtn = elOf(c))" severity="secondary" size="small" type="button" data-testid="product-add" :disabled="!quoteItems.parts.length" @click="openProduct()"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("items.new") }}</span></Button>
    </template>
    <p v-if="!rows.length" class="none oui-muted" data-testid="items-empty">{{ t("items.empty") }}</p>
    <div v-else class="box">
      <table class="oui-table pt" role="table" :aria-label="t('items.title')">
        <thead role="rowgroup">
          <tr role="row">
            <th role="columnheader" scope="col">{{ t("items.name") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.priceEach") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.profitEach") }}</th>
            <th role="columnheader" scope="col" class="oui-num">{{ t("parts.ordered") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.total") }}</th><th role="columnheader" scope="col" class="oui-num">{{ t("parts.totalProfit") }}</th>
            <th role="columnheader" scope="col" class="ph">{{ t("details.photo") }}</th>
          </tr>
        </thead>
        <tbody v-for="p in rows" :key="p.id" role="rowgroup" :data-item="p.id">
          <tr role="row" :class="{ opened: p.opened || p.ok }">
            <td role="cell" class="who">
              <div class="line">
                <OuiIcon class="kind" :icon="p.product ? productIcon : partIcon" :tone="p.product ? 'lime' : 'cobalt'" :data-kind="p.product ? 'product' : 'part'" />
                <InputText
                  type="text" autocomplete="off" spellcheck="false" class="nm" data-item-name :maxlength="ITEM_NAME_MAX" :aria-label="t('items.rename', { name: p.shown })" :placeholder="p.shown"
                  :model-value="typing?.id === p.id ? typing.text : p.name" @input="rename(p.id, $event)" @blur="typing = null"
                />
                <Button
                  v-if="p.opens" text severity="secondary" size="small" type="button" class="icon-btn-sm tw" data-testid="item-toggle" :aria-expanded="p.opened ? 'true' : 'false'"
                  :aria-label="t(p.product ? 'items.show' : 'items.showPart', { name: p.shown })" :title="t(p.product ? 'items.show' : 'items.showPart', { name: p.shown })" @click="open = { ...open, [p.id]: !p.opened }"
                ><OuiIcon :icon="p.opened ? I.chevronDown : I.chevronRight" :size="14" /></Button>
                <Button v-if="p.product" text severity="secondary" size="small" type="button" class="icon-btn-sm" data-testid="item-edit" :aria-label="t('items.edit', { name: p.shown })" :title="t('items.edit', { name: p.shown })" @click="openProduct(p.id)"><OuiIcon :icon="I.edit" :size="14" /></Button>
                <Button
                  text severity="secondary" size="small" type="button" class="icon-btn-sm" data-testid="item-drop" :aria-label="p.product ? t('items.split', { name: p.shown }) : t('common.removeNamed', { name: p.shown })"
                  :title="p.product ? t('items.split', { name: p.shown }) : t('common.removeNamed', { name: p.shown })" @click="p.product ? ask(p) : remove(p)"
                ><OuiIcon :icon="p.product ? I.unlink : I.x" :size="14" /></Button>
              </div>
              <p class="oui-meta num small">{{ p.notes.join(" · ") }}</p>
              <p v-if="p.missing.length" class="small bad" role="alert" data-testid="item-missing"><OuiIcon :icon="I.error" :size="14" /> {{ t("items.missing", { parts: p.missing.join(", ") }) }}</p>
            </td>
            <td role="cell" class="oui-num num" data-cell="price"><span class="cap" aria-hidden="true">{{ t("parts.priceEach") }}</span><span>{{ p.ok ? m(p.ok.price) : "—" }}</span></td>
            <td role="cell" class="oui-num num" data-cell="profit" :class="{ bad: p.ok && p.ok.profit < 0 }"><span class="cap" aria-hidden="true">{{ t("parts.profitEach") }}</span><span>{{ p.ok ? signed(p.ok.profit) : "—" }}</span></td>
            <td role="cell" class="oui-num qty"><span class="cap" aria-hidden="true">{{ t("parts.ordered") }}</span><Stepper :model-value="p.quantity" :min="1" :max="100000" :label="t('parts.quantity', { name: p.shown })" @update:model-value="(v) => setRow(p.id, { quantity: v })" /></td>
            <td role="cell" class="oui-num num" data-cell="total"><span class="cap" aria-hidden="true">{{ t("parts.total") }}</span><strong>{{ p.ok ? m(p.ok.orderTotal) : "—" }}</strong></td>
            <td role="cell" class="oui-num num" data-cell="totalProfit" :class="{ bad: p.ok && p.ok.orderProfit < 0 }"><span class="cap" aria-hidden="true">{{ t("parts.totalProfit") }}</span><span>{{ p.ok ? signed(p.ok.orderProfit) : "—" }}</span></td>
            <td role="cell" class="ph"><ItemPhoto :id="p.id" :name="p.shown" /></td>
          </tr>
          <tr v-if="p.ok" role="row" class="day" :class="{ opened: p.opened }"><td role="cell" colspan="7"><RowDaily :id="p.id" :name="p.shown" :product="p.product" /></td></tr>
          <tr v-if="p.opened" role="row" class="more" data-testid="item-parts">
            <td role="cell" colspan="7">
              <ul class="made" :aria-label="p.product ? t('parts.title') : t('items.showPart', { name: p.shown })">
                <li v-for="x in detailOf(p).parts" :key="x.key" :data-part="x.key">
                  <span class="mp"><OuiIcon :icon="partIcon" tone="cobalt" /><span><strong>{{ count(x.units, locale) }} × {{ x.shown }}</strong><span class="oui-meta">{{ x.from }}</span></span></span>
                  <span class="fig num"><span class="oui-meta">{{ t("items.costEach") }}</span>{{ x.cost }}</span>
                  <span class="fig num"><span class="oui-meta">{{ t("items.inPrice") }}</span>{{ x.share }}</span>
                  <span class="act"><Button v-if="!x.loose && !x.missing" text severity="secondary" size="small" type="button" data-testid="item-also-loose" @click="quotePart(x.key)">{{ t("items.alsoLoose") }}</Button></span>
                  <RowDaily v-if="p.ok && !x.missing" class="pday" :id="p.id" :name="x.shown" :product="p.product" :part="x.key" :bare="!p.product" />
                </li>
                <li v-for="x in detailOf(p).others" :key="x.id" :data-other="x.id">
                  <span class="mp"><OuiIcon :icon="x.icon" :tone="x.tone" /><span><strong>{{ x.shown }}</strong><span class="oui-meta">{{ x.note }}</span></span></span>
                  <span class="fig num"><span class="oui-meta">{{ t("items.costEach") }}</span>{{ x.cost }}</span>
                  <span class="fig num"><span class="oui-meta">{{ t("items.inPrice") }}</span>{{ x.share }}</span><span class="act" />
                </li>
              </ul>
              <p class="oui-meta small">{{ t(p.product ? "items.internal" : "items.internalPart") }}</p>
            </td>
          </tr>
        </tbody>
        <tfoot v-if="priced" role="rowgroup">
          <tr role="row" data-item-total>
            <th role="rowheader" scope="row" class="who">{{ t("parts.order") }} <span v-if="missingCount" class="oui-chip" data-tone="warn">{{ t("price.partial") }}</span></th>
            <td role="cell" class="skip" /><td role="cell" class="skip" /><td role="cell" class="oui-num num" data-cell="count"><span class="cap" aria-hidden="true">{{ t("parts.ordered") }}</span><span>{{ count(orderedCount, locale) }}</span></td>
            <td role="cell" class="oui-num num" data-cell="total"><span class="cap" aria-hidden="true">{{ t("parts.total") }}</span><strong>{{ m(priced.orderTotal) }}</strong></td>
            <td role="cell" class="oui-num num" data-cell="totalProfit" :class="{ bad: priced.orderProfit < 0 }"><span class="cap" aria-hidden="true">{{ t("parts.totalProfit") }}</span><strong>{{ signed(priced.orderProfit) }}</strong></td>
            <td role="cell" class="skip" />
          </tr>
        </tfoot>
      </table>
    </div>
    <div v-if="quoteItems.unquoted.length" class="out" role="group" aria-labelledby="items-out" data-testid="items-unquoted">
      <p class="out-head"><span id="items-out" class="oui-label">{{ t("items.unquoted") }}</span><Button v-if="quoteItems.unquoted.length > 1" severity="secondary" size="small" type="button" data-testid="items-add-all" @click="addAll"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("items.addAll") }}</span></Button></p>
      <ul>
        <li v-for="p in quoteItems.unquoted" :key="p.key" :data-unquoted="p.key">
          <span class="mp">{{ partName(p) }} <span class="oui-meta num">{{ t("qty.pieces", { n: p.pieces }) }}</span></span>
          <Button severity="secondary" size="small" type="button" :aria-label="t('items.addNamed', { name: partName(p) })" @click="quotePart(p.key)"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("items.add") }}</span></Button>
        </li>
      </ul>
    </div>
    <ProductDialog />
    <OuiConfirm
      v-model:visible="asking" danger :title="t('items.splitTitle', { name: split?.shown ?? '' })" :confirm-label="t('items.splitConfirm')" :cancel-label="t('manual.cancel')"
      @confirm="breakUp" @closed="refocus"
    ><p data-testid="item-split-ask">{{ t("items.splitAsk") }}</p></OuiConfirm>
  </OuiPanel>
</template>

<style scoped>
/* the panel draws its border inside its own edge: the darker rows stay 1px in, so that it runs all the way round them */
.box { container: items / inline-size; margin-inline: 1px; }
.box:not(:has(+ .out)) { margin-bottom: 1px; overflow: hidden; border-radius: 0 0 calc(var(--oui-radius-lg) - 1px) calc(var(--oui-radius-lg) - 1px); }
.none { padding: var(--oui-s3) var(--oui-s4); }
.pt { width: 100%; }
.pt td, .pt th { vertical-align: middle; }
.pt tbody + tbody { border-top: 1px solid var(--oui-border); }
.who { width: 40%; min-width: 0; }
.line { display: flex; align-items: center; gap: 2px; }
.kind { margin-inline-end: 6px; }
.nm { flex: 1 1 auto; min-width: 0; width: 100%; font-weight: 600; }
.ph { width: 60px; text-align: center; }
.small { margin-top: 2px; font-size: var(--oui-text-xs); white-space: normal; overflow-wrap: anywhere; }
.small.bad { font-weight: 600; }
.who > .small { margin: 6px 0 0 24px; } /* in line with the name field: the icon (16), its margin (6) and the gap (2) */
.cap { display: none; }
.bad { color: var(--oui-danger); }
.pt tr.opened > td { border-bottom: 0; }
.day > td { padding-top: 0; padding-inline-start: calc(var(--oui-s3) + 24px); } /* in line with the name field, as the notes */
.more > td { background: var(--oui-inset); }
.made .pday { grid-column: 1 / -1; padding: var(--oui-s1) 0 var(--oui-s2) 24px; }
.made { display: grid; grid-template-columns: minmax(0, 1fr) auto auto auto; gap: var(--oui-s2) var(--oui-s5); margin: 0; padding: 0; list-style: none; }
.made li { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
.mp { min-width: 0; overflow-wrap: anywhere; }
.made .mp { display: flex; align-items: center; gap: var(--oui-s2); }
.made .mp > span { min-width: 0; }
.made .mp .oui-meta { display: block; }
.fig { text-align: end; }
.fig > .oui-meta { display: block; font-size: var(--oui-text-xs); }
.out { padding: var(--oui-s2) var(--oui-s4) var(--oui-s3); border-top: 1px solid var(--oui-border); }
.out-head { display: flex; align-items: center; justify-content: space-between; min-height: 32px; }
.out ul { display: grid; gap: var(--oui-s1); margin: 0; padding: 0; list-style: none; }
.out li { display: flex; align-items: center; justify-content: space-between; gap: var(--oui-s2); }
tfoot th, tfoot td { border-top: 1px solid var(--oui-border); background: var(--oui-inset); }
tfoot th { text-align: start; }
.pt tfoot :is(th, td) { border-bottom: 0; } /* the panel's border, or the next block's, is right under it */
/* too narrow for seven columns: the name and the photo take a line, the figures sit under it with their own captions (the roles keep the table a table) */
@container items (max-width: 839px) {
  .pt, .pt tbody, .pt tfoot { display: block; }
  .pt thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .pt tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--oui-s2) var(--oui-s3); padding: var(--oui-s3) var(--oui-s4); }
  .pt tfoot { border-top: 1px solid var(--oui-border); }
  .pt td, .pt th { display: block; width: auto; height: auto; padding: 0; border: 0; background: none; text-align: start; }
  .pt tfoot, .pt tr.more { background: var(--oui-inset); }
  .who, .more > td, .day > td { grid-column: 1 / -1; }
  .pt tr.day { padding-top: 0; }
  .pt tr:has(> .ph) > .who { grid-row: 1; padding-inline-end: 56px; }
  .pt td.ph { grid-row: 1; grid-column: 1 / -1; justify-self: end; align-self: start; width: 44px; }
  .pt .skip { display: none; }
  .cap { display: block; font-size: var(--oui-text-xs); color: var(--oui-muted); }
}
@container items (max-width: 439px) {
  .pt tr { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .made { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .made .mp, .made .act { grid-column: 1 / -1; }
  .fig { text-align: start; }
}
</style>
