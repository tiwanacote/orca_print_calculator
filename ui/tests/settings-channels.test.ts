import { afterEach, beforeEach, describe, expect, test } from "vitest";
import ChannelEditor from "../src/components/settings/ChannelEditor.vue";
import { addChannel, problemMessage, problemsFor, removeChannel } from "../src/components/settings/channelOps";
import { MAX_TIERS } from "../src/engine/channels";
import { t } from "../src/i18n";
import { store } from "../src/state/store";
import { byText, flush, installHost, lastToast, mountComponent, resetStore, type, unmountComponent } from "./settings-helpers";

beforeEach(() => { resetStore(); installHost(); });
afterEach(unmountComponent);
const ids = () => store.settings.channels.map((c) => c.id);
const open = async (root: HTMLElement, name: string) => { const b = root.querySelector<HTMLElement>(`button[aria-label='Edit ${name}']`)!; b.focus(); b.click(); await flush(); return dialog()!; };
/** The window of the channel being edited: it is rendered in the body, outside the list. */
const dialog = () => document.querySelector<HTMLElement>(".channel-dialog");
const settle = async () => { await new Promise((r) => setTimeout(r)); await flush(); };

describe("channel validation maps to inline errors", () => {
  test("every engine code has copy and shows on the right element", async () => {
    const id = addChannel();
    const root = mountComponent(ChannelEditor);
    const win = await open(root, "My channel");
    type(win.querySelector(`#channel-name-${id}`)!, "  ");
    await flush();
    expect(win.textContent!.split(t("channel.def.name_empty"))).toHaveLength(2); // once, under the name
    expect(root.textContent).toContain(t("channel.fixFees"));
    for (const c of ["name_empty", "no_tiers", "too_many_tiers", "not_natural", "first_tier_not_zero", "tiers_not_ascending", "pct_plus_tax_too_high", "duplicate_id"] as const) {
      expect(problemMessage({ code: c }), c).not.toMatch(/^channel\.def\./);
    }
    expect(problemMessage({ code: "too_many_tiers" })).toContain(String(MAX_TIERS));
  });

  test("fee plus tax over 90% flags the channel but keeps what was typed", async () => {
    const id = addChannel();
    const root = mountComponent(ChannelEditor);
    const win = await open(root, "My channel");
    const [fee, , tax] = [...win.querySelectorAll<HTMLInputElement>(".form-grid input")];
    type(fee!, "60"); type(tax!, "40"); await flush();
    expect(store.settings.channels.find((c) => c.id === id)).toMatchObject({ taxBp: 4000 });
    expect(problemsFor(id).map((p) => p.code)).toContain("pct_plus_tax_too_high");
    expect(win.textContent).toContain("Fee plus tax can't pass 90%.");
    expect(root.textContent).toContain(t("channel.fixFees")); // still marked in the list once the window is closed
  });

  test("duplicate ids are reported and adding never creates one", () => {
    const a = addChannel(), b = addChannel();
    expect(new Set([a, b]).size).toBe(2);
    store.settings = { ...store.settings, channels: [...store.settings.channels, { ...store.settings.channels[1]! }] };
    expect(problemsFor(a).length + problemsFor(store.settings.channels[2]!.id).length).toBeGreaterThan(0);
    expect(problemsFor(a).concat(problemsFor(b)).some((p) => p.code === "duplicate_id")).toBe(true);
  });
});

describe("a channel is edited in a window", () => {
  test("the pencil opens it with the values of that channel; changes are saved as they are typed and Done closes it", async () => {
    const id = addChannel();
    const root = mountComponent(ChannelEditor);
    expect(dialog()).toBeNull();
    const win = await open(root, "My channel");
    expect(win.getAttribute("role")).toBe("dialog");
    expect(win.querySelector(".oui-dialog-title")!.textContent).toBe("Edit My channel");
    expect(root.querySelector(".ce-list input[type=text]")).toBeNull(); // nothing opens inside the list
    const name = win.querySelector<HTMLInputElement>(`#channel-name-${id}`)!;
    expect(document.activeElement).toBe(name);
    type(name, "Market"); await flush();
    expect(store.settings.channels.find((c) => c.id === id)!.name).toBe("Market");
    expect(root.querySelector(".ce-list")!.textContent).toContain("Market");
    win.querySelector<HTMLElement>("[data-testid=channel-done]")!.click(); await settle();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(root.querySelector("button[aria-label='Edit Market']"));
  });

  test("Escape closes it and keeps what was typed", async () => {
    const id = addChannel();
    const win = await open(mountComponent(ChannelEditor), "My channel");
    type(win.querySelector(`#channel-name-${id}`)!, "Fair"); await flush();
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); await settle();
    expect(dialog()).toBeNull();
    expect(store.settings.channels.find((c) => c.id === id)!.name).toBe("Fair");
  });

  test("adding a channel opens it with its name ready to be replaced", async () => {
    const root = mountComponent(ChannelEditor), before = ids().length;
    byText(root, "button", t("channel.add"))!.click(); await flush();
    expect(ids()).toHaveLength(before + 1);
    const name = document.activeElement as HTMLInputElement;
    expect(name.id).toBe(`channel-name-${ids()[before]}`);
    expect(name.value.slice(name.selectionStart!, name.selectionEnd!)).toBe("My channel");
  });

  test("a channel deleted meanwhile closes its window, and Undo does not open it again", async () => {
    const id = addChannel();
    await open(mountComponent(ChannelEditor), "My channel");
    removeChannel(id); await settle();
    expect(dialog()).toBeNull();
    lastToast()!.action!.run(); await settle();
    expect(ids()).toContain(id);
    expect(dialog()).toBeNull();
  });
});

describe("price tiers", () => {
  test("add up to the limit, then the button stops adding; remove frees a slot", async () => {
    const id = addChannel();
    const root = mountComponent(ChannelEditor);
    const win = await open(root, "My channel");
    byText(win, "button", t("channel.addTiers"))!.click(); await flush();
    const add = () => byText(win, "button", t("channel.addTier"))!;
    for (let i = 0; i < 12; i++) { add().click(); await flush(); }
    const tiers = () => store.settings.channels.find((c) => c.id === id)!.tiers;
    expect(tiers()).toHaveLength(MAX_TIERS);
    expect(add().getAttribute("aria-disabled")).toBe("true");
    expect(problemsFor(id)).toEqual([]);
    (win.querySelector("button[aria-label^='Remove From price']") as HTMLElement).click(); await flush();
    expect(tiers()).toHaveLength(MAX_TIERS - 1);
    expect(add().getAttribute("aria-disabled")).toBe("false");
  });

  test("first tier row is read-only", async () => {
    addChannel();
    const root = mountComponent(ChannelEditor);
    const win = await open(root, "My channel");
    byText(win, "button", t("channel.addTiers"))!.click(); await flush();
    expect(win.querySelectorAll(".tr-grid.first")).toHaveLength(1);
    expect(win.querySelectorAll(".tr-grid.first input")).toHaveLength(0);
  });
});

describe("delete and undo", () => {
  test("delete restores at the same index with compare and default state", async () => {
    store.settings = { ...store.settings, defaultChannelId: "direct" };
    const mid = addChannel(); addChannel();
    store.settings = { ...store.settings, defaultChannelId: mid };
    const before = ids();
    expect(removeChannel(mid)).toBe(true);
    expect(ids()).not.toContain(mid);
    expect(store.settings.defaultChannelId).toBe("direct");
    expect(lastToast()?.title).toBe("My channel deleted");
    lastToast()!.action!.run();
    expect(ids()).toEqual(before);
    expect(store.settings.defaultChannelId).toBe(mid);
    expect(store.settings.comparedChannelIds).toContain(mid);
  });

  test("the last remaining channel cannot be deleted and shows no trash button", () => {
    const root = mountComponent(ChannelEditor);
    expect(removeChannel("direct")).toBe(false);
    expect(root.querySelector("button[aria-label^='Delete']")).toBeNull();
    expect(root.querySelector("input[type=checkbox]")).toBeNull();
  });
});
