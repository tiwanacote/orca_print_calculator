<script setup lang="ts">
// The pieces of a plate in perspective. Says nothing the card does not say in words, so a screen reader skips it.
import { ref, shallowRef, watch } from "vue";
import { PICTURE, plateImage } from "../../plateShape";

const props = defineProps<{ shape: string; color: string | null }>();
const emit = defineEmits<{ lost: [shape: string] }>();
const canvas = ref<HTMLCanvasElement | null>(null);
const pixels = shallowRef<Uint8ClampedArray<ArrayBuffer> | null>(null);

watch(() => [props.shape, props.color] as const, async ([shape, color], _, onCleanup) => {
  let current = true;
  onCleanup(() => { current = false; });
  const made = await plateImage(shape, color);
  if (!current) return;
  if (made) pixels.value = made;
  else emit("lost", shape);
}, { immediate: true });
watch([pixels, canvas], () => {
  if (pixels.value) canvas.value?.getContext("2d")?.putImageData(new ImageData(pixels.value, PICTURE, PICTURE), 0, 0);
}, { flush: "post" });
</script>

<template>
  <div class="picture" aria-hidden="true" data-testid="plate-picture"><canvas ref="canvas" :width="PICTURE" :height="PICTURE" /></div>
</template>

<style scoped>
.picture { padding: 3px; background: var(--oui-inset); border: 1px solid var(--oui-border); border-radius: var(--oui-radius-lg); }
.picture canvas { display: block; width: 100%; height: 100%; }
</style>
