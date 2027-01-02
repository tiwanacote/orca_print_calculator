<script setup lang="ts">
// The shop's filaments, in the Filament group of Settings › Costs: what each is and what a kg of it costs. The pencil opens one in
// its window (docs/ux.md §5.3).
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import { computed, useId } from "vue";
import { money, safeColor } from "../../format";
import { t } from "../../i18n";
import { byLabel, filamentLabel } from "../../state/filaments";
import { liveCurrency as currency, locale, store } from "../../state/store";
import { OuiIcon, OuiSwatch } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import FilamentDialog from "./FilamentDialog.vue";
import { addToList, editInList, removeFilament } from "./filamentOps";
import { UNIT } from "./units";

const list = computed(() => [...store.settings.filaments].sort(byLabel));
const id = useId();
</script>

<template>
  <div class="fl">
    <h4 :id="id" class="sm oui-muted">{{ t("filament.list") }}</h4>
    <p v-if="!list.length" class="oui-meta fl-empty" data-filaments-empty>{{ t("filament.empty") }}</p>
    <ul v-else class="fl-list" :aria-labelledby="id">
      <li v-for="f in list" :key="f.key" class="fl-row" data-filament-row>
        <OuiSwatch :color="safeColor(f.color)" :size="20" />
        <span class="fl-main">
          <span class="fl-name oui-truncate">{{ filamentLabel(f) }}</span>
          <span class="oui-meta">{{ f.material }}</span>
        </span>
        <span v-if="f.minor !== null" class="num">{{ money(f.minor, currency, locale) }}{{ UNIT.kg }}</span>
        <span v-else class="oui-meta">{{ t("match.price.general") }}</span>
        <Button text severity="secondary" type="button" class="icon-btn" aria-haspopup="dialog" :aria-label="t('channel.edit', { name: filamentLabel(f) })" @click="editInList(f)"><OuiIcon :icon="I.edit" /></Button>
        <Button text severity="secondary" type="button" class="icon-btn" :aria-label="t('common.removeNamed', { name: filamentLabel(f) })" @click="removeFilament(f.key)"><OuiIcon :icon="I.trash" /></Button>
      </li>
    </ul>
    <Button text type="button" data-testid="filament-new" @click="addToList"><OuiIcon :icon="I.plus" /><span>{{ t("filament.add") }}</span></Button>
    <FilamentDialog />
  </div>
</template>

<style scoped>
.fl { margin-top: var(--oui-s4); }
.fl > h4 { margin: 0 0 var(--oui-s1); font-weight: 400; }
.fl-empty { max-width: 72ch; }
.fl-list { list-style: none; margin: 0 0 var(--oui-s2); padding: 0; border-top: 1px solid var(--oui-border); }
.fl-row { display: flex; align-items: center; gap: var(--oui-s2); min-height: 48px; padding: 4px 0; border-bottom: 1px solid var(--oui-border); }
.fl-main { display: grid; flex: 1 1 auto; min-width: 0; }
.fl-name { font-weight: 500; }
</style>
