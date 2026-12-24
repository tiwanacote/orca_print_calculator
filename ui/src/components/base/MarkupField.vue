<script setup lang="ts">
// Model and displayed value both use markup basis points. The optional slider covers the usual range (0-500%) in the box's own 5% steps;
// the box still takes any markup up to MAX_MARKUP_BP, and the slider then rests at its end without changing the value.
import Slider from "@orca-plugins/ui-foundation/src/ui/Slider.vue";
import { MAX_MARKUP_BP, SLIDER_MARKUP_PCT } from "../../state/markup";
import PercentField from "./PercentField.vue";

const STEP_BP = 500;
withDefaults(
  defineProps<{ modelValue: number; label: string; defaultValue?: number; helper?: string; id?: string; width?: "sm" | "md"; slider?: boolean }>(),
  { defaultValue: undefined, helper: undefined, id: undefined, width: undefined, slider: false },
);
const emit = defineEmits<{ "update:modelValue": [value: number]; reset: [] }>();
function onUpdate(v: number | null): void {
  if (v !== null) emit("update:modelValue", v);
}
</script>

<template>
  <div class="mf">
    <PercentField
      :id="id" :model-value="modelValue" :label="label" :helper="helper" :width="width" :min="0" :max="MAX_MARKUP_BP" :step="STEP_BP"
      :default-value="defaultValue" @update:model-value="onUpdate" @reset="emit('reset')"
    />
    <!-- in whole percent, so a screen reader reads "100", not basis points -->
    <Slider
      v-if="slider" class="mf-slider" :model-value="modelValue / 100" :min="0" :max="SLIDER_MARKUP_PCT" :step="STEP_BP / 100" :aria-label="label"
      @update:model-value="(v) => onUpdate(Math.round(v * 100))"
    />
  </div>
</template>

<style scoped>
.mf { min-width: 0; }
.mf-slider { margin-top: 8px; }
</style>
