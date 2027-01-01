<script setup lang="ts">
// Figures of the Quote cards in one line, with a dot between each two. A line that breaks starts with no dot: it is out of the box.
</script>

<template>
  <div class="fs"><dl><slot /></dl></div>
</template>

<style scoped>
.fs { overflow: hidden; }
dl { --gap: clamp(28px, 6cqi, 56px); display: flex; flex-wrap: wrap; gap: var(--oui-s2) 0; margin: 0 0 0 calc(-1 * var(--gap)); }
dl > :deep(*) { position: relative; padding-inline-start: var(--gap); }
dl > :deep(*)::before { content: ""; position: absolute; top: 20px; inset-inline-start: calc(var(--gap) / 2 - 2px); width: 4px; height: 4px; border-radius: 50%; background: var(--oui-muted); opacity: .7; }
</style>
