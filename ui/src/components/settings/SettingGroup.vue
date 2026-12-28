<script setup lang="ts">
// One subject of Settings › Costs or Settings › Pricing: its icon, its name, what it is and how it works, and under that its fields.
// `options`: what each choice of its field does, one line each.
import { useId } from "vue";
import { OuiIcon, type OuiIconData, type OuiTone } from "@orca-plugins/ui-foundation/src/components";

defineProps<{ icon: OuiIconData; tone: OuiTone; title: string; help: string; options?: { name: string; help: string }[] }>();
const id = useId();
</script>

<template>
  <section class="cg" :aria-labelledby="id">
    <OuiIcon :icon="icon" :tone="tone" tile />
    <div class="cg-body">
      <h3 :id="id" class="oui-strong cg-title">{{ title }}</h3>
      <p class="oui-meta cg-help">{{ help }}</p>
      <dl v-if="options" class="oui-meta opts">
        <template v-for="o in options" :key="o.name"><dt class="oui-strong">{{ o.name }}</dt><dd>{{ o.help }}</dd></template>
      </dl>
      <slot />
    </div>
  </section>
</template>

<style scoped>
.cg { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--oui-s3); padding-block: var(--oui-s4); }
.cg + .cg { border-top: 1px solid var(--oui-border); }
.cg:first-of-type { padding-top: 0; }
.cg:last-of-type { padding-bottom: 0; }
.cg-body { container-type: inline-size; min-width: 0; }
.cg-title { line-height: 28px; } /* in line with the icon tile */
.cg-help { max-width: 72ch; margin-bottom: var(--oui-s3); }
.opts { display: grid; grid-template-columns: fit-content(38%) minmax(0, 1fr); gap: var(--oui-s1) var(--oui-s3); max-width: 72ch; margin: 0 0 var(--oui-s3); }
.opts dd { margin: 0; }
@container (max-width: 439px) { .opts { display: block; } .opts dd + dt { margin-top: var(--oui-s2); } }
.cg-body :deep(.form-grid) { grid-template-columns: repeat(auto-fill, minmax(min(232px, 100%), 1fr)); } /* wide enough for the longest label on one line */
</style>
