// The slider under the markup box: one value, two controls (OrderControls, Settings › Pricing).
import { expect, test } from "vitest";
import { nextTick } from "vue";
import FirstRunChecklist from "../src/components/FirstRunChecklist.vue";
import OrderControls from "../src/components/price/OrderControls.vue";
import PricingDefaults from "../src/components/settings/PricingDefaults.vue";
import { derived, store } from "../src/state/store";
import { mount } from "./priceKit";
import { sale } from "./saleKit";

const thumb = (root: ParentNode) => root.querySelector<HTMLElement>("[role=slider]")!;
const now = (root: ParentNode) => [thumb(root).getAttribute("aria-valuenow"), thumb(root).getAttribute("aria-valuemin"), thumb(root).getAttribute("aria-valuemax")];
const press = async (root: ParentNode, key: string) => { thumb(root).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); await nextTick(); await nextTick(); };
const type = async (input: HTMLInputElement, text: string) => {
  input.focus();
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await nextTick();
  input.blur();
  await nextTick();
};

test("the slider, the box and the price share one markup", async () => {
  sale("USD", 5000);
  const { root, app } = mount(OrderControls);
  try {
    const input = root.querySelector<HTMLInputElement>("#price-margin")!;
    await type(input, "100");
    expect(now(root)).toEqual(["100", "0", "500"]);
    expect(thumb(root).getAttribute("aria-label")).toBe("Markup");
    const before = derived.value.selected;
    await press(root, "ArrowRight");
    expect(input.value).toBe("105");
    expect(store.draft.overrides.targetMarkupBp).toBe(10_500);
    expect(before?.ok && derived.value.selected?.ok && derived.value.selected.price > before.price).toBe(true);
    await press(root, "End");
    expect(input.value).toBe("500");
    await press(root, "Home");
    expect(input.value).toBe("0");
  } finally { app.unmount(); root.remove(); }
});

test("a markup over 500% stays as typed, with the slider at its end", async () => {
  sale("USD", 5000);
  const { root, app } = mount(OrderControls);
  try {
    const input = root.querySelector<HTMLInputElement>("#price-margin")!;
    await type(input, "700");
    expect(now(root)).toEqual(["500", "0", "500"]);
    expect(input.value).toBe("700");
    expect(store.draft.overrides.targetMarkupBp).toBe(70_000);
  } finally { app.unmount(); root.remove(); }
});

test("Settings › Pricing has the slider and keeps the stored margin in step", async () => {
  sale("USD", 5000);
  const { root, app } = mount(PricingDefaults);
  try {
    await type(root.querySelector<HTMLInputElement>(".mf input")!, "95");
    await press(root, "ArrowRight");
    expect(store.settings.defaults).toMatchObject({ targetMarkupBp: 10_000, targetMarginBp: 5000 });
  } finally { app.unmount(); root.remove(); }
});

test("the narrow first-run field keeps only the box", () => {
  sale("USD", 5000);
  const { root, app } = mount(FirstRunChecklist);
  try { expect(root.querySelector("[role=slider]")).toBeNull(); } finally { app.unmount(); root.remove(); }
});
