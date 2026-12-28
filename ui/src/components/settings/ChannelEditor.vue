<script setup lang="ts">
// Settings › Sales channels: Direct plus whatever the user adds; the pencil opens a channel in its window (docs/ux.md §5.3).
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Checkbox from "@orca-plugins/ui-foundation/src/ui/Checkbox.vue";
import RadioButton from "@orca-plugins/ui-foundation/src/ui/RadioButton.vue";
import { computed, ref } from "vue";
import { money, percent } from "../../format";
import { t } from "../../i18n";
import { liveCurrency as currency, locale, store } from "../../state/store";
import type { ChannelDef } from "../../state/types";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import ChannelDialog from "./ChannelDialog.vue";
import { addChannel, problemsFor, removeChannel, setCompared, setDefaultChannel } from "./channelOps";

const editing = ref<string | null>(null);
const channels = computed(() => store.settings.channels);
const multi = computed(() => channels.value.length > 1);

function summary(c: ChannelDef): string {
  if (c.tiers.length > 1) return t("channel.steps", { n: c.tiers.length });
  const f = c.tiers[0];
  return !f || (f.pctBp === 0 && f.fixedMinor === 0) ? t("summary.noFees") : t("channel.feeSummary", { pct: percent(f.pctBp, locale.value), fixed: money(f.fixedMinor, currency.value, locale.value) });
}
const invalid = (c: ChannelDef): boolean => problemsFor(c.id).length > 0;
</script>

<template>
  <div class="ce" :class="{ multi }">
    <!-- the two controls at the start of each row are named by the column they stand in -->
    <div v-if="multi" class="ce-head sm oui-muted" data-channel-head><span>{{ t("channel.col.compare") }}</span><span>{{ t("channel.col.default") }}</span><span class="ce-head-name">{{ t("channel.col.channel") }}</span></div>
    <ul class="ce-list">
      <li v-for="c in channels" :key="c.id" class="ce-item">
        <div class="ce-row">
          <span v-if="multi" class="ce-pick" :title="t('channel.col.compare')"><Checkbox binary :model-value="store.settings.comparedChannelIds.includes(c.id)" :aria-label="t('channel.compare', { name: c.name })" @update:model-value="(v: boolean) => setCompared(c.id, v)" /></span>
          <span v-if="multi" class="ce-pick" :title="t('channel.col.default')"><RadioButton name="default-channel" :value="c.id" :model-value="store.settings.defaultChannelId" :aria-label="t('common.labelValue', { label: t('channel.default'), value: c.name })" @update:model-value="setDefaultChannel(c.id)" /></span>
          <span class="ce-main">
          <span class="ce-name oui-truncate">{{ c.name }}</span>
          <span v-if="invalid(c)" class="oui-chip badge" data-tone="danger">{{ t("channel.fixFees") }}</span>
          <span class="oui-muted num sm ce-fee">{{ summary(c) }}</span>
          <Button text severity="secondary" type="button" class="icon-btn" aria-haspopup="dialog" :aria-label="t('channel.edit', { name: c.name })" @click="editing = c.id"><OuiIcon :icon="I.edit" /></Button>
          <Button v-if="multi" text severity="secondary" type="button" class="icon-btn" :aria-label="t('channel.delete', { name: c.name })" @click="removeChannel(c.id)"><OuiIcon :icon="I.trash" /></Button>
          </span>
        </div>
      </li>
    </ul>
    <Button text type="button" @click="editing = addChannel()"><OuiIcon :icon="I.plus" /><span>{{ t("channel.add") }}</span></Button>
    <ChannelDialog v-model:channel-id="editing" />
  </div>
</template>

<style scoped>
.ce-list { list-style: none; margin: 0 0 8px; padding: 0; border-top: 1px solid var(--oui-border); }
.ce-item { border-bottom: 1px solid var(--oui-border); }
.ce-row, .ce-main { display: flex; align-items: center; min-height: 40px; min-width: 0; }
.ce-main { flex: 1 1 auto; }
.ce-main > * + * { margin-left: 8px; }
/* With two or more channels the rows are a table of three columns: compare, default, the channel. The first two are as wide as
   their heading (in any language), and each row's checkbox and radio sit centred under it. Without subgrid the rows stay a
   plain line each and the headings are left out: the two controls keep their names as tooltip and accessible name. */
.ce-head { display: none; }
@supports (grid-template-columns: subgrid) {
  .ce.multi { display: grid; grid-template-columns: max-content max-content minmax(0, 1fr); column-gap: var(--oui-s3); justify-items: start; }
  .ce.multi > * { grid-column: 1 / -1; }
  .ce.multi :is(.ce-head, .ce-list, .ce-item, .ce-row) { display: grid; grid-template-columns: subgrid; justify-self: stretch; }
  .ce.multi :is(.ce-item, .ce-row) { grid-column: 1 / -1; }
}
.ce-head { align-items: end; min-height: 24px; padding-bottom: 4px; }
.ce-head > :not(.ce-head-name), .ce-pick { justify-self: center; }
.ce-pick { display: inline-flex; }
.ce-name { flex: 1 1 auto; min-width: 0; font-weight: 500; }
.ce-fee { flex: none; }
</style>
