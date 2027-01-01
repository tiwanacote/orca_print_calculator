<script setup lang="ts">
// What is being quoted, one card each: a product (parts from any plate, with how many of each it takes) or a loose part. At the right,
// what is typed: the ordered quantity and its own markup; at the left, what comes out of it. A card opens to show what each of its
// parts costs and makes (QuotePart.vue): that is for the shop, the customer's sheet only has the row. Below, the parts of the plates
// that no row takes, so that nothing is left out unseen.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import InputText from "@orca-plugins/ui-foundation/src/ui/InputText.vue";
import { computed, nextTick, ref } from "vue";
import { OuiConfirm, OuiIcon, OuiPanel, showToast } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { splitLargestRemainder } from "../../engine/quoteCosts";
import type { ChannelOk, ItemRow } from "../../engine/quote";
import { count } from "../../format";
import { numberFormat } from "../../engine/money";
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
import Fig from "./Fig.vue";
import FigStrip from "./FigStrip.vue";
import ItemPhoto from "./ItemPhoto.vue";
import ProductDialog from "./ProductDialog.vue";
import QuotePart from "./QuotePart.vue";
import RowDaily from "./RowDaily.vue";
import RowMarkup from "./RowMarkup.vue";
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
  if (r.product) out.push(t("items.madeOf", { parts: r.parts.map((x) => `${count(x.units, locale.value)}\u00a0×\u00a0${partName(x)}`).join(" + ") })); // a line never ends between a number and its part
  else {
    const n = p ? count(p.perRun, locale.value) : "";
    out.push(t("items.loose"));
    if (p) out.push(p.plates.length > 1 ? t("parts.onPlates", { n, plates: plateList(p.plates) }) : t("parts.perPlate", { n }));
  }
  if (ch?.flags.discounted) out.push(`${t("batch.discount")} ${pct(ch.effectiveDiscountBp)}`);
  return out;
}

const looseKeys = computed(() => new Set(quoteItems.value.rows.filter((r) => !r.product).map((r) => r.parts[0]!.key)));
const qty = (e3: number): string => numberFormat(locale.value, { maximumFractionDigits: 3 }).format(e3 / 1000);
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
/** Sell a part of a product loose too, or no longer. */
const sellLoose = (x: { key: string; shown: string; loose: boolean }): void => { if (x.loose) drop({ id: looseId(x.key), product: false, shown: x.shown }); else quotePart(x.key); };
const toneOf = (minor: number | undefined): "good" | "bad" | undefined => (minor === undefined ? undefined : minor < 0 ? "bad" : "good");
const addAll = (): void => { for (const p of quoteItems.value.unquoted) quotePart(p.key); };
</script>

<template>
  <OuiPanel class="items" :icon="I.receipt" tone="lime" flush :title="t('items.title')">
    <template #actions>
      <Button :ref="(c) => (addBtn = elOf(c))" severity="secondary" size="small" type="button" data-testid="product-add" :disabled="!quoteItems.parts.length" @click="openProduct()"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("items.new") }}</span></Button>
    </template>
    <p v-if="!rows.length" class="none oui-muted" data-testid="items-empty">{{ t("items.empty") }}</p>
    <div v-else class="box">
      <ul class="cards" role="list" :aria-label="t('items.title')">
        <li v-for="p in rows" :key="p.id" class="card" :class="{ product: p.product }" :data-item="p.id">
          <div class="head">
            <OuiIcon class="kind" :icon="p.product ? productIcon : partIcon" :tone="p.product ? undefined : 'cobalt'" :size="20" :data-kind="p.product ? 'product' : 'part'" />
            <div class="who">
              <InputText
                type="text" autocomplete="off" spellcheck="false" class="nm" data-item-name :maxlength="ITEM_NAME_MAX" :aria-label="t('items.rename', { name: p.shown })" :placeholder="p.shown"
                :model-value="typing?.id === p.id ? typing.text : p.name" @input="rename(p.id, $event)" @blur="typing = null"
              />
              <Button
                v-if="p.opens" text severity="secondary" size="small" type="button" class="icon-btn-sm toggle" data-testid="item-toggle" :aria-expanded="p.opened ? 'true' : 'false'"
                :aria-label="t(p.product ? 'items.show' : 'items.showPart', { name: p.shown })" :title="t(p.product ? 'items.show' : 'items.showPart', { name: p.shown })" @click="open = { ...open, [p.id]: !p.opened }"
              ><OuiIcon :icon="p.opened ? I.chevronDown : I.chevronRight" /></Button>
            </div>
            <div class="acts">
              <Button v-if="p.product" text severity="secondary" size="small" type="button" class="icon-btn-sm" data-testid="item-edit" :aria-label="t('items.edit', { name: p.shown })" :title="t('items.edit', { name: p.shown })" @click="openProduct(p.id)"><OuiIcon :icon="I.edit" /></Button>
              <Button
                text severity="secondary" size="small" type="button" class="icon-btn-sm" data-testid="item-drop" :aria-label="p.product ? t('items.split', { name: p.shown }) : t('common.removeNamed', { name: p.shown })"
                :title="p.product ? t('items.split', { name: p.shown }) : t('common.removeNamed', { name: p.shown })" @click="p.product ? ask(p) : remove(p)"
              ><OuiIcon :icon="p.product ? I.unlink : I.x" /></Button>
            </div>
            <div class="ph"><ItemPhoto :id="p.id" :name="p.shown" :hint="!p.product" /></div>
            <div class="notes">
              <p class="oui-meta num small">{{ p.notes.join(" · ") }}</p>
              <p v-if="p.missing.length" class="small bad" role="alert" data-testid="item-missing"><OuiIcon :icon="I.error" :size="14" /> {{ t("items.missing", { parts: p.missing.join(", ") }) }}</p>
            </div>
          </div>
          <div class="body" role="group" :aria-label="t('daily.rowOf', { name: p.shown })" :data-daily="p.id">
            <div class="main">
              <dl class="figs">
                <Fig cell="price" :label="t('parts.priceEach')" :value="p.ok ? m(p.ok.price) : '—'" />
                <Fig cell="total" strong :label="t('parts.total')" :value="p.ok ? m(p.ok.orderTotal) : '—'" />
                <Fig cell="profit" :label="t('parts.profitEach')" :value="p.ok ? signed(p.ok.profit) : '—'" :tone="p.ok && p.ok.profit < 0 ? 'bad' : undefined" />
                <Fig cell="totalProfit" strong :label="t('parts.totalProfit')" :value="p.ok ? signed(p.ok.orderProfit) : '—'" :tone="toneOf(p.ok?.orderProfit)" />
              </dl>
              <RowDaily v-if="p.ok" :id="p.id" class="daily" :product="p.product" />
            </div>
            <div class="side">
              <div class="qty"><span class="cap" aria-hidden="true">{{ t("parts.ordered") }}</span><Stepper :model-value="p.quantity" :min="1" :max="100000" :label="t('parts.quantity', { name: p.shown })" @update:model-value="(v) => setRow(p.id, { quantity: v })" /></div>
              <RowMarkup v-if="p.ok" :id="p.id" :product="p.product" />
            </div>
          </div>
          <div v-if="p.opened" class="subs" data-testid="item-parts">
            <h3 v-if="p.product" :id="`subs-${p.id}`" class="subs-title">{{ t("items.subparts") }}</h3>
            <ul role="list" :aria-label="p.product ? undefined : t('items.showPart', { name: p.shown })" :aria-labelledby="p.product ? `subs-${p.id}` : undefined">
              <QuotePart v-for="x in detailOf(p).parts" :key="x.key" :row="p.id" :product="p.product" :part="x" @loose="sellLoose(x)" />
              <li v-for="x in detailOf(p).others" :key="x.id" class="other" :data-other="x.id">
                <OuiIcon :icon="x.icon" :tone="x.tone" />
                <div class="other-who"><strong>{{ x.shown }}</strong><span class="oui-meta">{{ x.note }}</span></div>
                <FigStrip><Fig cell="cost" strong :label="t('items.costEach')" :value="x.cost" /><Fig cell="share" strong :label="t('items.inPrice')" :value="x.share" /></FigStrip>
              </li>
            </ul>
            <p class="oui-meta small">{{ t(p.product ? "items.internal" : "items.internalPart") }}</p>
          </div>
        </li>
      </ul>
      <div v-if="priced" class="order" role="group" aria-labelledby="items-order" data-item-total>
        <p class="order-name"><span id="items-order" class="oui-label">{{ t("parts.order") }}</span> <span v-if="missingCount" class="oui-chip" data-tone="warn">{{ t("price.partial") }}</span></p>
        <dl>
          <Fig cell="count" :label="t('parts.ordered')" :value="count(orderedCount, locale)" />
          <Fig cell="total" strong :label="t('parts.total')" :value="m(priced.orderTotal)" />
          <Fig cell="totalProfit" strong :label="t('parts.totalProfit')" :value="signed(priced.orderProfit)" :tone="toneOf(priced.orderProfit)" />
        </dl>
      </div>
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
/* the panel draws its border inside its own edge: the darker bar stays 1px in, so that it runs all the way round it */
.box { container: items / inline-size; margin-inline: 1px; }
.box:not(:has(+ .out)) { margin-bottom: 1px; overflow: hidden; border-radius: 0 0 calc(var(--oui-radius-lg) - 1px) calc(var(--oui-radius-lg) - 1px); }
.none { padding: var(--oui-s3) var(--oui-s4); }
.cards, .subs > ul { display: grid; gap: var(--oui-s3); margin: 0; padding: 0; list-style: none; }
.cards { padding: var(--oui-s3); }
/* --side: the column of what is typed; the cards of the parts, one step in, end their own where this one starts */
.card { --side: clamp(200px, 30cqi, 264px); min-width: 0; border: 1px solid var(--oui-border); border-radius: var(--oui-radius-xl); }
.head { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; grid-template-areas: "kind who acts ph" ". notes notes ph"; gap: var(--oui-s2) var(--oui-s3); align-items: center; padding: var(--oui-s4); }
.kind { grid-area: kind; }
.who { grid-area: who; position: relative; display: flex; align-items: center; gap: var(--oui-s2); min-width: 0; }
.nm { flex: 1 1 auto; min-width: 0; width: 100%; font-size: var(--oui-text-lg); font-weight: 600; }
.product .nm { padding-inline-end: 38px; }
.product .toggle { position: absolute; inset-inline-end: 3px; } /* a product opens from its own field */
.acts { grid-area: acts; display: flex; gap: var(--oui-s1); }
.ph { grid-area: ph; align-self: start; }
.notes { grid-area: notes; min-width: 0; }
.small { margin: 0; font-size: var(--oui-text-sm); white-space: normal; overflow-wrap: anywhere; }
.small.bad { margin-top: var(--oui-s1); font-weight: 600; color: var(--oui-danger); }
.body { display: grid; grid-template-columns: minmax(0, 1fr) var(--side); border-top: 1px solid var(--oui-border); }
.main { display: grid; gap: var(--oui-s4); align-content: start; min-width: 0; padding: var(--oui-s4); }
.figs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--oui-s3) var(--oui-s4); margin: 0; }
.product .main :deep(dd:not(.fg-note)) { font-weight: 700; }
.daily { padding-top: var(--oui-s4); border-top: 1px solid var(--oui-border); }
.side { display: grid; gap: var(--oui-s3); align-content: start; padding: var(--oui-s4); border-inline-start: 1px solid var(--oui-border); }
.cap { display: block; min-height: 24px; font-size: var(--oui-text-sm); line-height: 24px; color: var(--oui-muted); }
.card :deep(.stepper) { display: grid; grid-template-columns: 40px minmax(48px, 1fr) 40px; width: 100%; }
.card :deep(.stepper .stepper-btn) { width: 40px; }
.subs { display: grid; gap: var(--oui-s3); padding: var(--oui-s4); border-top: 1px solid var(--oui-border); }
.subs-title { margin: 0; font-size: var(--oui-text-lg); font-weight: 650; }
.other { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oui-s2) var(--oui-s3); padding: var(--oui-s3) var(--oui-s4); border: 1px solid var(--oui-border); border-radius: var(--oui-radius-xl); }
.other-who { flex: 1 1 160px; min-width: 0; overflow-wrap: anywhere; }
.other-who > strong { display: block; }
.order { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--oui-s2) var(--oui-s5); padding: var(--oui-s3) var(--oui-s4); border-top: 1px solid var(--oui-border); background: var(--oui-inset); }
.order-name { margin: 0; }
.order > dl { display: flex; flex-wrap: wrap; gap: var(--oui-s2) var(--oui-s8); margin: 0; }
.mp { min-width: 0; overflow-wrap: anywhere; }
.out { padding: var(--oui-s2) var(--oui-s4) var(--oui-s3); border-top: 1px solid var(--oui-border); }
.out-head { display: flex; align-items: center; justify-content: space-between; min-height: 32px; }
.out ul { display: grid; gap: var(--oui-s1); margin: 0; padding: 0; list-style: none; }
.out li { display: flex; align-items: center; justify-content: space-between; gap: var(--oui-s2); }
/* too narrow for the two columns: what is typed goes under what comes out of it */
@container items (max-width: 559px) {
  .head { grid-template-areas: "kind who who ph" ". notes acts ph"; }
  .notes { align-self: start; }
  .body { grid-template-columns: minmax(0, 1fr); }
  .side { grid-template-columns: repeat(2, minmax(0, 1fr)); border-inline-start: 0; border-top: 1px solid var(--oui-border); }
}
</style>
