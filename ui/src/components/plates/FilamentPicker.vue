<script setup lang="ts">
// "Change" on a slot: the general cost, then the shop's filaments with the best fit for the slot first, and a new one.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import IconField from "@orca-plugins/ui-foundation/src/ui/IconField.vue";
import InputIcon from "@orca-plugins/ui-foundation/src/ui/InputIcon.vue";
import InputText from "@orca-plugins/ui-foundation/src/ui/InputText.vue";
import Listbox from "@orca-plugins/ui-foundation/src/ui/Listbox.vue";
import { computed, ref, useId, watch } from "vue";
import { safeColor } from "../../format";
import { t } from "../../i18n";
import { chooseFilament, quoteFilaments } from "../../state/filamentActions";
import { filamentLabel, fitScore } from "../../state/filaments";
import { derived } from "../../state/store";
import type { Filament, SlotMatchView } from "../../state/types";
import { OuiIcon, OuiSwatch } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import Popover from "../base/Popover.vue";
import { addForSlot } from "../settings/filamentOps";
import { kgMoney, UNKNOWN } from "./slots";

const props = defineProps<{ match: SlotMatchView; open: boolean; anchor: HTMLElement | null }>();
const emit = defineEmits<{ close: [] }>();

type Opt = { id: string; filament: Filament | null; title: string; sub: string };
const GENERAL = "general";
const q = ref("");
const list = ref<{ $el?: HTMLElement } | null>(null);
const general = computed(() => derived.value.defaults.filamentPerKgMinor);

const options = computed<Opt[]>(() => {
  const needle = q.value.trim().toLowerCase();
  const own = quoteFilaments.value.filter((f) => !needle || [f.material, f.brand, f.name].join(" ").toLowerCase().includes(needle))
    .map((f) => ({ f, score: fitScore(props.match.slot, f) })).sort((a, b) => a.score - b.score)
    .map(({ f }) => ({ id: f.key, filament: f, title: filamentLabel(f) || UNKNOWN, sub: [f.material, f.minor === null ? t("match.price.general") : kgMoney(f.minor)].filter(Boolean).join(" · ") }));
  return needle ? own : [{ id: GENERAL, filament: null, title: t("match.source.general"), sub: general.value ? kgMoney(general.value) : t("filament.generalUnset") }, ...own];
});
watch(() => props.open, (o) => { if (o) q.value = ""; });
const selectedId = computed(() => props.match.filament?.key ?? (props.match.source === "general" || props.match.source === "preset" || props.match.source === "none" ? GENERAL : null));
function pick(o: Opt | undefined): void {
  if (!o) return;
  chooseFilament(props.match, o.filament);
  emit("close");
}
function add(): void {
  props.anchor?.focus(); // the window gives focus back to what had it, and this list is about to go
  emit("close");
  addForSlot(props.match);
}
// Enter in the search picks the first result (the best fit); ArrowDown moves into the list.
function onSearchKey(e: KeyboardEvent): void {
  if (e.key === "Enter") { e.preventDefault(); pick(options.value[0]); }
  else if (e.key === "ArrowDown") { e.preventDefault(); list.value?.$el?.querySelector<HTMLElement>(".oui-listbox-list")?.focus(); }
}
const lid = `fp-${useId()}`;
</script>

<template>
  <Popover :open="open" :anchor="anchor" :label="t('match.change')" @close="emit('close')">
    <div class="picker">
      <IconField class="search">
        <InputIcon><OuiIcon :icon="I.search" /></InputIcon>
        <InputText v-model="q" type="text" autocomplete="off" spellcheck="false" fluid :aria-label="t('picker.search')" :placeholder="t('picker.search')" @keydown="onSearchKey" />
      </IconField>
      <Listbox
        :id="lid" ref="list" class="list" :model-value="selectedId" :options="options" option-label="title" option-value="id"
        :aria-label="t('picker.search')" @change="(e) => e.value && pick(options.find((o) => o.id === e.value))"
      >
        <template #option="{ option }">
          <span class="opt" :data-filament="option.id" @click.stop="pick(option)">
            <OuiSwatch v-if="option.filament" :color="safeColor(option.filament.color)" :size="16" />
            <OuiIcon v-else :icon="I.coins" :size="16" />
            <span class="text">
              <span class="title oui-truncate">{{ option.title }}</span>
              <span class="sub sm oui-muted num oui-truncate">{{ option.sub }}</span>
            </span>
          </span>
        </template>
        <template #empty><span class="sm oui-muted empty">{{ t("picker.empty", { q }) }}</span></template>
      </Listbox>
      <div class="hairline foot"><Button text size="small" type="button" data-testid="filament-add" @click="add"><OuiIcon :icon="I.plus" :size="14" /><span>{{ t("filament.add") }}</span></Button></div>
    </div>
  </Popover>
</template>

<style scoped>
.picker > * + * { margin-top: 8px; }
.search { display: block; }
.list :deep(.oui-listbox-option) { padding: 0; }
.opt { display: flex; align-items: center; width: 100%; min-height: 36px; padding: 6px 12px; }
.opt > * + * { margin-left: 8px; }
.text { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.foot { padding-top: 4px; }
.empty { padding: 8px; display: block; }
</style>
