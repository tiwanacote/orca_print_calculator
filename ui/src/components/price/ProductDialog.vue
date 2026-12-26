<script setup lang="ts">
// Build or edit a product: its name, how many were ordered and how many of each part one of them takes, from any plate. The cost and
// the price are those the quote will show once it is saved. Focus goes back to the control that opened it.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Dialog from "@orca-plugins/ui-foundation/src/ui/Dialog.vue";
import { computed, ref, watch } from "vue";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { pieceCosts } from "../../engine/items";
import { count } from "../../format";
import { t } from "../../i18n";
import { newKey } from "../../ids";
import { itemLabels, partName } from "../../itemLabels";
import { ITEM_NAME_MAX, MAX_PIECES } from "../../state/items";
import { closeProduct, productDialog } from "../../state/productDialog";
import { derived, locale, quoteItems, saveProduct, store, tryProduct } from "../../state/store";
import Stepper from "../base/Stepper.vue";
import { useDialogFocus } from "../base/dialogFocus";
import TextField from "../settings/TextField.vue";
import { m } from "./priceState";

const editing = computed(() => quoteItems.value.rows.find((r) => r.id === productDialog.id) ?? null);
const id = ref("");
const name = ref("");
const quantity = ref(1);
const units = ref<Record<string, number>>({});
/** Plates taken whole since the window opened: a part on two of them takes the pieces of both. */
const whole = ref<number[]>([]);
const tried = ref(false);

const focus = useDialogFocus();
watch(() => productDialog.open, (open) => {
  if (!open) return;
  focus.capture();
  const r = editing.value;
  id.value = r?.id ?? `prod:${newKey("p")}`;
  name.value = r?.name ?? "";
  quantity.value = r?.quantity ?? 1;
  units.value = Object.fromEntries((r?.parts ?? []).map((p) => [p.key, p.units]));
  whole.value = [];
  tried.value = false;
}, { flush: "sync" });

const costs = computed(() => { try { return pieceCosts(derived.value.quoteInput); } catch { return new Map<string, { cost: number }>(); } });
/** The other products that keep a part, so that nothing is quoted twice unnoticed. One made by itself gives its parts up. */
const takenBy = computed(() => {
  const labels = itemLabels(quoteItems.value.rows, store.draft.title), out = new Map<string, string[]>();
  for (const r of quoteItems.value.rows) if (r.product && r.touched && r.id !== id.value) for (const p of r.parts) out.set(p.key, [...(out.get(p.key) ?? []), labels.get(r.id)!]);
  return out;
});
const plates = computed(() => derived.value.snapshots.filter((p) => store.draft.plates[p.index]?.include !== false && p.parts?.length).map((p) => ({
  index: p.index, title: p.name ? t("plate.titleNamed", { n: p.index + 1, name: p.name }) : t("plate.title", { n: p.index + 1 }),
  parts: p.parts!.map((x) => ({
    key: x.key, pieces: x.pieces, name: partName({ name: x.name, plates: [p.index] }), cost: costs.value.get(x.key)?.cost, taken: takenBy.value.get(x.key)?.join(", ") ?? "",
    elsewhere: quoteItems.value.parts.find((y) => y.key === x.key)?.plates.filter((i) => i !== p.index).map((i) => i + 1).join(", ") ?? "",
  })),
})));
const gone = computed(() => (editing.value?.parts ?? []).filter((p) => p.missing && units.value[p.key]));

function take(key: string, n: number): void { units.value = { ...units.value, [key]: n }; }
function takePlate(index: number): void {
  whole.value = [...new Set([...whole.value, index])];
  const on = derived.value.snapshots.filter((p) => whole.value.includes(p.index)).flatMap((p) => p.parts ?? []);
  for (const { key } of derived.value.snapshots.find((p) => p.index === index)?.parts ?? []) take(key, on.filter((x) => x.key === key).reduce((n, x) => n + x.pieces, 0));
}
const product = computed(() => {
  const names = new Map([...(editing.value?.parts ?? []), ...quoteItems.value.parts].map((p) => [p.key, p.name]));
  return { id: id.value, name: name.value, quantity: quantity.value, of: Object.entries(units.value).filter(([, n]) => n > 0).map(([key, n]) => ({ key, name: names.get(key) ?? "", units: n })) };
});
const figures = computed(() => (productDialog.open && product.value.of.length && !gone.value.length ? tryProduct(product.value) : null));
const error = computed(() => (product.value.of.length ? "" : "product.none"));

function save(): void {
  tried.value = true;
  if (error.value) return;
  saveProduct(product.value);
  closeProduct();
}
</script>

<template>
  <Dialog
    :visible="productDialog.open" modal :draggable="false" :header="t(editing ? 'product.titleEdit' : 'items.new')" class="product-dialog app-chrome"
    @update:visible="(v: boolean) => { if (!v) closeProduct(); }" @after-hide="focus.restore()"
  >
    <div class="pd">
      <p class="oui-muted pd-intro">{{ t("product.help") }}</p>
      <div class="pd-top">
        <TextField v-model="name" class="pd-name" :label="t('product.name')" :placeholder="editing ? itemLabels(quoteItems.rows, store.draft.title).get(editing.id) : undefined" :maxlength="ITEM_NAME_MAX" data-testid="product-name" />
        <div class="pd-qty"><span class="sm oui-muted" aria-hidden="true">{{ t("product.ordered") }}</span><Stepper v-model="quantity" :min="1" :max="100000" :label="t('product.ordered')" /></div>
      </div>
      <ul v-if="gone.length" class="pd-list gone" data-testid="product-gone">
        <li v-for="p in gone" :key="p.key">
          <span class="pd-what"><strong>{{ p.name || "—" }}</strong><span class="oui-meta bad">{{ t("product.gone") }}</span></span>
          <Button text severity="secondary" size="small" type="button" :aria-label="t('common.removeNamed', { name: p.name || '—' })" @click="take(p.key, 0)">{{ t("common.remove") }}</Button>
        </li>
      </ul>
      <section v-for="p in plates" :key="p.index" class="pd-plate" :aria-label="p.title" :data-plate="p.index">
        <div class="pd-head"><h3 class="oui-strong">{{ p.title }}</h3><Button text severity="secondary" size="small" type="button" data-testid="product-whole" :aria-label="`${t('product.whole')}, ${p.title}`" @click="takePlate(p.index)">{{ t("product.whole") }}</Button></div>
        <ul class="pd-list">
          <li v-for="x in p.parts" :key="x.key" :data-part="x.key" :class="{ on: units[x.key] }">
            <span class="pd-what"><strong>{{ x.name }}</strong><span class="oui-meta num">{{ t("parts.perPlate", { n: count(x.pieces, locale) }) }}<template v-if="x.cost !== undefined"> · {{ t("product.costEach", { amount: m(x.cost) }) }}</template><template v-if="x.elsewhere"> · {{ t("product.elsewhere", { plates: x.elsewhere }) }}</template><template v-if="x.taken"> · {{ t("product.taken", { name: x.taken }) }}</template></span></span>
            <Stepper :model-value="units[x.key] ?? 0" :min="0" :max="MAX_PIECES" :label="t('product.units', { name: x.name })" @update:model-value="(v) => take(x.key, v)" />
          </li>
        </ul>
      </section>
      <p v-if="tried && error" class="sm bad pd-error" role="alert" data-testid="product-error"><OuiIcon :icon="I.error" :size="14" /> {{ t(error) }}</p>
    </div>
    <template #footer>
      <p class="pd-sum num" aria-live="polite" data-testid="product-figures"><template v-if="figures">{{ t("product.figures", { cost: m(figures.cost), price: m(figures.price) }) }}</template></p>
      <Button text severity="secondary" type="button" @click="closeProduct">{{ t("manual.cancel") }}</Button>
      <Button type="button" data-testid="product-save" @click="save">{{ t(editing ? "product.save" : "product.add") }}</Button>
    </template>
  </Dialog>
</template>

<style>
.oui-dialog.product-dialog { width: min(640px, calc(100vw - 32px)); max-height: calc(100vh - 64px); }
.product-dialog .pd { display: grid; gap: var(--oui-s3); }
.product-dialog .pd-intro, .product-dialog .pd-error, .product-dialog .pd-sum { margin: 0; }
.product-dialog .pd-top { display: flex; flex-wrap: wrap; align-items: end; gap: var(--oui-s3); }
.product-dialog .pd-name { flex: 1 1 260px; }
.product-dialog .pd-qty { flex: 0 1 160px; }
.product-dialog .pd-qty > .sm { display: block; margin-bottom: 4px; }
.product-dialog .pd-plate { border: 1px solid var(--oui-border); border-radius: var(--oui-radius-lg); }
.product-dialog .pd-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px var(--oui-s2); padding: var(--oui-s1) var(--oui-s2) var(--oui-s1) var(--oui-s3); background: var(--oui-inset); border-radius: var(--oui-radius-lg) var(--oui-radius-lg) 0 0; }
.product-dialog .pd-list { margin: 0; padding: 0; list-style: none; }
.product-dialog .pd-list li { display: flex; align-items: center; gap: var(--oui-s3); padding: var(--oui-s2) var(--oui-s3); }
.product-dialog .pd-list li + li { border-top: 1px solid var(--oui-border); }
.product-dialog .pd-list li.on { background: var(--oui-primary-soft); }
.product-dialog .pd-list .stepper { flex: 0 0 140px; }
.product-dialog .pd-what { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.product-dialog .pd-what > .oui-meta { display: block; white-space: normal; }
.product-dialog .bad { color: var(--oui-danger); }
.product-dialog .pd-sum { margin-inline-end: auto; font-weight: 600; }
</style>
