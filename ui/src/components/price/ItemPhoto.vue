<script setup lang="ts">
// The photo of one row of the Quote table, the same one the customer's sheet prints. With none, the square asks for a file; with one,
// it opens a window with the photo in full, to change it or take it off.
import Button from "@orca-plugins/ui-foundation/src/ui/Button.vue";
import Dialog from "@orca-plugins/ui-foundation/src/ui/Dialog.vue";
import { computed, ref, watch } from "vue";
import { OuiIcon, showToast } from "@orca-plugins/ui-foundation/src/components";
import * as I from "@orca-plugins/ui-foundation/src/icons";
import { t } from "../../i18n";
import { keepPhoto, PHOTO_TYPES } from "../../photoPick";
import { inThisDraft } from "../../state/draftUndo";
import { setRowPhoto, store } from "../../state/store";
import { loadPhotos, photoData, photoLost } from "../../state/templates";
import { useDialogFocus } from "../base/dialogFocus";

const props = defineProps<{ id: string; name: string }>();
const photoOf = (id: string): string | undefined => store.draft.details?.rows?.[id]?.photo;
const photo = computed(() => photoOf(props.id));
const src = computed(() => (photo.value ? photoData(photo.value) : ""));
const lost = computed(() => !!photo.value && photoLost(photo.value));
watch(photo, () => void loadPhotos(store.draft.details), { immediate: true });
const label = computed(() => t(photo.value ? "photo.edit" : "photo.add", { name: props.name }));

const open = ref(false), busy = ref(false);
const file = ref<HTMLInputElement | null>(null);
const focus = useDialogFocus();
const pick = (): void => file.value?.click();
function press(): void {
  if (!photo.value) { pick(); return; }
  focus.capture();
  open.value = true;
}
async function onPick(e: Event): Promise<void> {
  const el = e.target as HTMLInputElement, f = el.files?.[0], gen = store.draft.gen, id = props.id;
  el.value = "";
  if (!f) return;
  busy.value = true;
  const next = await keepPhoto(f);
  busy.value = false;
  if (next && store.draft.gen === gen) setRowPhoto(id, next); // another quote may be open by now
}
function remove(): void {
  const id = props.id, was = photo.value;
  open.value = false;
  setRowPhoto(id);
  showToast({ title: t("photo.removed", { name: props.name }), action: { label: t("common.undo"), run: inThisDraft(() => { if (!photoOf(id)) setRowPhoto(id, was); }) } });
}
</script>

<template>
  <Button text severity="secondary" type="button" class="ip" :class="{ has: src }" data-testid="item-photo" :aria-label="label" :title="label" :aria-busy="busy ? 'true' : undefined" @click="press">
    <img v-if="src" :src="src" alt="">
    <OuiIcon v-else :icon="lost ? I.warning : I.camera" :size="18" />
    <span class="ip-mark" aria-hidden="true"><OuiIcon :icon="photo ? I.edit : I.plus" :size="11" /></span>
  </Button>
  <input ref="file" type="file" :accept="PHOTO_TYPES" class="hidden" tabindex="-1" aria-hidden="true" data-testid="item-photo-file" @change="onPick">
  <Dialog v-model:visible="open" modal :draggable="false" :header="t('photo.title', { name })" class="photo-dialog app-chrome" @after-hide="focus.restore()">
    <div class="pf">
      <img v-if="src" :src="src" :alt="t('photo.title', { name })" data-testid="photo-full">
      <p v-else-if="lost" class="bad" role="status">{{ t("details.photoLost") }}</p>
      <p class="oui-muted sm">{{ t("photo.sheet") }}</p>
    </div>
    <template #footer>
      <Button text severity="danger" type="button" class="pf-remove" data-testid="photo-remove" @click="remove"><OuiIcon :icon="I.trash" :size="14" /><span>{{ t("details.photoRemove") }}</span></Button>
      <Button severity="secondary" type="button" data-testid="photo-replace" :aria-busy="busy ? 'true' : undefined" @click="pick"><OuiIcon :icon="I.upload" :size="14" /><span>{{ t("details.photoReplace") }}</span></Button>
      <Button type="button" data-testid="photo-done" @click="open = false">{{ t("photo.done") }}</Button>
    </template>
  </Dialog>
</template>

<style>
.orca-ui .ip.oui-btn { position: relative; display: inline-grid; place-items: center; width: 44px; height: 44px; min-width: 0; min-height: 0; padding: 0; overflow: visible; color: var(--oui-muted); border: 1px dashed var(--oui-border-strong, var(--oui-muted)); border-radius: var(--oui-radius); }
.orca-ui .ip.oui-btn:hover { color: var(--oui-text); border-color: var(--oui-primary-mark); }
.orca-ui .ip.oui-btn.has { border-style: solid; border-color: var(--oui-border); }
.ip > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; border-radius: inherit; background: #fff; }
.ip-mark { position: absolute; right: -5px; bottom: -5px; display: grid; place-items: center; width: 18px; height: 18px; color: var(--oui-text); background: var(--oui-raised); border: 1px solid var(--oui-border); border-radius: 50%; }
.ip:hover > .ip-mark { color: var(--oui-primary-text); border-color: var(--oui-primary-mark); }
.oui-dialog.photo-dialog { width: min(480px, calc(100vw - 32px)); max-height: calc(100vh - 64px); }
.photo-dialog .pf { display: grid; gap: var(--oui-s2); }
.photo-dialog .pf > * { margin: 0; }
.photo-dialog .pf > img { justify-self: center; max-width: 100%; max-height: min(360px, 50vh); object-fit: contain; background: #fff; border: 1px solid var(--oui-border); border-radius: var(--oui-radius); }
.photo-dialog .bad { color: var(--oui-danger); }
.photo-dialog .pf-remove { margin-inline-end: auto; }
</style>

<style scoped>
.hidden { display: none; }
</style>
