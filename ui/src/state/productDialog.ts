// The "New product" window: closed, adding (id null) or editing the product `id`.
import { reactive } from "vue";

export const productDialog = reactive({ open: false, id: null as string | null });
export const openProduct = (id: string | null = null): void => { productDialog.id = id; productDialog.open = true; }; // id first: opening reads it
export const closeProduct = (): void => { Object.assign(productDialog, { open: false, id: null }); };
