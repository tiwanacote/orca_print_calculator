<script lang="ts">
/** `chip`: a word beside the label, in the list only. */
export type SelectOption = { value: string; label: string; icon?: OuiIconData; tone?: OuiTone; chip?: string };
</script>

<script setup lang="ts">
// The foundation's Select with the NumberField head (override dot + reset) so cost sections look uniform.
import Select from "@orca-plugins/ui-foundation/src/ui/Select.vue";
import { useId } from "vue";
import { OuiHint, OuiIcon, type OuiIconData, type OuiTone } from "@orca-plugins/ui-foundation/src/components";
import ResetButton from "../base/ResetButton.vue";
import { t } from "../../i18n";

withDefaults(
  defineProps<{ modelValue: string; label: string; options: SelectOption[]; overridden?: boolean; defaultText?: string; helper?: string; hideLabel?: boolean; editable?: boolean }>(), // editable: a value of one's own can be typed
  { overridden: false, defaultText: "", helper: undefined, hideLabel: false, editable: false },
);
defineEmits<{ "update:modelValue": [value: string]; reset: [] }>();
const fid = `sf-${useId()}`;
</script>

<template>
  <div class="sf">
    <div class="sf-head row" :class="{ 'oui-sr': hideLabel }">
      <span v-if="overridden" class="ovr-dot" aria-hidden="true" />
      <span v-if="overridden" class="oui-sr">{{ t("a11y.edited") }}</span>
      <label :id="`${fid}-l`" class="sm oui-muted">{{ label }}</label>
      <ResetButton v-if="overridden" :label="label" :default-text="defaultText" @click="$emit('reset')" />
      <OuiHint v-if="helper" :label="label"><span :id="`${fid}-d`">{{ helper }}</span></OuiHint>
    </div>
    <Select :input-id="fid" :model-value="modelValue" :options="options" option-label="label" option-value="value" :aria-labelledby="`${fid}-l`" :aria-describedby="helper ? `${fid}-d` : undefined" :editable="editable" fluid @update:model-value="(v: string) => $emit('update:modelValue', v)">
      <template v-if="options.some((o) => o.icon || o.chip)" #option="{ option }"><span class="sf-opt"><OuiIcon v-if="option.icon" :icon="option.icon" :tone="option.tone" /><span>{{ option.label }}</span><span v-if="option.chip" class="oui-chip" data-tone="primary">{{ option.chip }}</span></span></template>
    </Select>
  </div>
</template>

<style scoped>
.sf { min-width: 0; }
.sf-head { min-height: 24px; }
.sf-opt { display: inline-flex; align-items: center; min-width: 0; }
.sf-opt > * + * { margin-left: 8px; }
.sf-head > * + * { margin-left: 4px; }
</style>
