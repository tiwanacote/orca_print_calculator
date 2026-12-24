<script setup lang="ts">
// A quote sheet drawn from a design's HTML (template/). It lives in a shadow root: its styles and the app's never meet, and it prints
// and breaks across pages like the classic sheet. `paper`: the sheet that prints, so its @page rules apply to the document.
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { SheetModel } from "../../quoteExport";
import { mountSheet } from "../../template/mount";
import { drawSheet } from "../../template/view";

const props = defineProps<{ model: SheetModel; html: string; paper?: boolean }>();
const host = ref<HTMLElement | null>(null);
let root: ShadowRoot | null = null;
let rules: HTMLStyleElement | null = null;

function draw(): void {
  if (!host.value) return;
  root ??= host.value.attachShadow({ mode: "open" });
  const { page, fonts } = mountSheet(root, drawSheet(props.model, props.html));
  const css = (props.paper ? page : "") + fonts;
  if (!css) { rules?.remove(); rules = null; return; }
  if (!rules) { rules = document.createElement("style"); rules.dataset.sheet = ""; document.head.append(rules); }
  rules.textContent = css;
}
onMounted(draw);
watch(() => [props.model, props.html, props.paper], draw, { flush: "post" });
onBeforeUnmount(() => rules?.remove());
</script>

<template>
  <article ref="host" class="quote-sheet designed" :lang="model.lang" />
</template>

<style scoped>
.quote-sheet { width: 720px; max-width: 100%; min-height: 120px; margin: 0 auto; background: #FFFFFF; border: 1px solid #DDE1E0; }
@media print { .quote-sheet { width: auto; min-height: 0; margin: 0; border: 0; background: none; } }
</style>
