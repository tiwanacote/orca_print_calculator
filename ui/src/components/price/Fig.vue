<script setup lang="ts">
// One figure of the Quote cards: its name over its value, and what there is to say of it underneath. Goes inside a <dl>.
defineProps<{ label: string; value: string; cell?: string; tone?: "good" | "bad" | "warn"; strong?: boolean; note?: string; hint?: string }>();
</script>

<template>
  <div class="fg" :class="[tone, { strong }]" :data-cell="cell" :title="hint">
    <dt>{{ label }}</dt>
    <dd class="num">{{ value }}</dd>
    <dd v-if="note" class="fg-note num">{{ note }}</dd>
  </div>
</template>

<style scoped>
.fg { min-width: 0; }
dt { font-size: var(--oui-text-sm); color: var(--oui-muted); }
dd { margin: 0; font-size: var(--oui-text-lg); line-height: 1.45; font-weight: 500; }
.strong > dd { font-weight: 700; }
.good > dd { color: var(--oui-primary-text); }
.bad > dd { color: var(--oui-danger); }
.warn > dd { color: var(--oui-warning); }
.fg > .fg-note { max-width: 26ch; font-size: var(--oui-text-xs); font-weight: 400; white-space: normal; }
.fg:not(.warn) > .fg-note { color: var(--oui-muted); }
</style>
