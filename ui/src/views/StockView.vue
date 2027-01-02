<script setup lang="ts">
// Extras and stock: the extras catalog with its counts on hand.
import { OuiPanel } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import ExtrasCatalog from "../components/settings/ExtrasCatalog.vue";
import { t } from "../i18n";
</script>

<template>
  <main class="oui-page stock" tabindex="-1">
    <h2 class="oui-sr" tabindex="-1" data-view-title>{{ t("nav.stock") }}</h2>
    <OuiPanel :icon="I.parcel" tone="violet" :hint-label="t('stock.extras')" aria-labelledby="stock-extras-h">
      <template #title><span id="stock-extras-h">{{ t("stock.extras") }}</span></template>
      <template #hint>{{ t("stock.extrasHelp") }}</template>
      <ExtrasCatalog />
    </OuiPanel>
  </main>
</template>

<style scoped>
.stock:focus { outline: none; }
</style>
