<script setup lang="ts">
// Edit one sales channel: name, fee, fixed fee, tax and its price tiers (docs/ux.md §5.3). Like all of Settings, each change is saved
// as it is made, so there is nothing to confirm or cancel. Focus goes back to the control that opened it.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Dialog from "@orca-plugins/ui-foundation/src/ui/Dialog.vue";
import { computed, ref, watch } from "vue";
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { t } from "../../i18n";
import { liveCurrency as currency, liveDigits as digits } from "../../state/store";
import { useDialogFocus } from "../base/dialogFocus";
import MoneyField from "../base/MoneyField.vue";
import PercentField from "../base/PercentField.vue";
import { channelById, problemMessage, problemsFor, updateChannel, updateTier } from "./channelOps";
import ChannelTierRows from "./ChannelTierRows.vue";
import TextField from "./TextField.vue";

/** The id of the channel being edited; null while closed. */
const id = defineModel<string | null>("channelId", { required: true });
const channel = computed(() => (id.value === null ? undefined : channelById(id.value)));
const first = computed(() => channel.value?.tiers[0] ?? { minMinor: 0, pctBp: 0, fixedMinor: 0, shippingMinor: 0 });
const problems = computed(() => (id.value === null ? [] : problemsFor(id.value)));
const nameError = computed(() => (problems.value.some((p) => p.code === "name_empty") ? t("channel.def.name_empty") : ""));
const feeProblems = computed(() => [...new Set(problems.value.filter((p) => !p.tier && p.code !== "name_empty").map(problemMessage))]);
const major = computed(() => 10 ** digits.value);
const tiersOpen = ref(false);

const focus = useDialogFocus();
watch(id, (now) => {
  if (now === null) return;
  focus.capture();
  tiersOpen.value = false;
}, { flush: "sync" });
watch(channel, (c) => { if (!c) id.value = null; }); // deleted meanwhile: an Undo must not open it again
const close = (): void => { id.value = null; };
function focusName(): void {
  const el = document.getElementById(`channel-name-${id.value}`) as HTMLInputElement | null;
  el?.focus();
  el?.select();
}
</script>

<template>
  <Dialog
    :visible="!!channel" modal :draggable="false" :header="t('channel.edit', { name: channel?.name.trim() || t('channel.col.channel') })" class="channel-dialog app-chrome"
    @update:visible="(v: boolean) => { if (!v) close(); }" @show="focusName" @after-hide="focus.restore()"
  >
    <div v-if="channel" class="cd">
      <TextField :id="`channel-name-${channel.id}`" :model-value="channel.name" :label="t('field.name')" :maxlength="40" :error="nameError" @update:model-value="(v) => updateChannel(channel!.id, { name: v })" />
      <div class="form-grid">
        <PercentField :model-value="first.pctBp" :label="t('field.fee')" :step="50" :max="9000" :helper="t('field.feeHelp')" @update:model-value="(v) => v !== null && updateTier(channel!.id, 0, { pctBp: v })" />
        <MoneyField :model-value="first.fixedMinor" :label="t('field.fixedFee')" :digits="digits" :currency="currency" :step="major" @update:model-value="(v) => v !== null && updateTier(channel!.id, 0, { fixedMinor: v })" />
        <PercentField :model-value="channel.taxBp" :label="t('field.tax')" :step="50" :max="9000" :helper="t('field.taxHelp')" @update:model-value="(v) => v !== null && updateChannel(channel!.id, { taxBp: v })" />
      </div>
      <p v-for="p in feeProblems" :key="p" class="sm bad" role="alert">{{ p }}</p>
      <ChannelTierRows v-if="channel.tiers.length > 1 || tiersOpen" :channel-id="channel.id" />
      <div v-else><Button text type="button" @click="tiersOpen = true"><OuiIcon :icon="I.plus" /><span>{{ t("channel.addTiers") }}</span></Button></div>
    </div>
    <template #footer>
      <Button type="button" data-testid="channel-done" @click="close">{{ t("photo.done") }}</Button>
    </template>
  </Dialog>
</template>

<style>
.oui-dialog.channel-dialog { width: min(600px, calc(100vw - 32px)); max-height: calc(100vh - 64px); }
.channel-dialog .cd { display: grid; gap: var(--oui-s3); }
.channel-dialog .cd > .bad { margin: 0; }
</style>
