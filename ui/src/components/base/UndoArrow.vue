<script setup lang="ts">
// The one undo arrow of the page (ResetButton, MaterialRow): its orange lives here only, lighter on dark so it stays readable.
import { OuiIcon } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
</script>

<template>
  <OuiIcon :icon="I.undo" class="undo-arrow" />
</template>

<style scoped>
.undo-arrow { color: #D34300; }
.orca-dark .undo-arrow { color: #FF7B3D; }
</style>
