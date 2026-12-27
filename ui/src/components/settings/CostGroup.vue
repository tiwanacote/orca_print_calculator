<script setup lang="ts">
// One kind of cost in Settings › Costs: its icon, its name, what it is and how to work it out, and under that its fields.
import { useId } from "vue";
import { OuiIcon, type OuiIconData, type OuiTone } from "@orca-plugins/ui-foundation/src/components";

defineProps<{ icon: OuiIconData; tone: OuiTone; title: string; help: string }>();
const id = useId();
</script>

<template>
  <section class="cg" :aria-labelledby="id">
    <OuiIcon :icon="icon" :tone="tone" tile />
    <div class="cg-body">
      <h3 :id="id" class="oui-strong cg-title">{{ title }}</h3>
      <p class="oui-meta cg-help">{{ help }}</p>
      <slot />
    </div>
  </section>
</template>

<style scoped>
.cg { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--oui-s3); padding-block: var(--oui-s4); }
.cg + .cg { border-top: 1px solid var(--oui-border); }
.cg:first-of-type { padding-top: 0; }
.cg:last-of-type { padding-bottom: 0; }
.cg-title { line-height: 28px; } /* in line with the icon tile */
.cg-help { max-width: 72ch; margin-bottom: var(--oui-s3); }
</style>
