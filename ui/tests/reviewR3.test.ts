// Review loop round 3 (2026-12): one test per confirmed finding in the page.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { nextTick } from "vue";

const calls: { cmd: string; args: Record<string, unknown> }[] = [];
let reply: (cmd: string, args: Record<string, unknown>) => unknown = () => ({});
vi.mock("../src/bridge", async (orig) => ({
  ...(await orig<typeof import("../src/bridge")>()),
  call: vi.fn(async (cmd: string, args: Record<string, unknown>) => { calls.push({ cmd, args }); return reply(cmd, args); }),
}));
import MachineSection from "../src/components/costs/MachineSection.vue";
import SalesSection from "../src/components/costs/SalesSection.vue";
import { t } from "../src/i18n";
import { closeQuote, openQuote, useCurrentSettings } from "../src/state/quotes";
import * as S from "../src/state/store";
import { savedQuotes } from "../src/mock/fixtures";
import { field, mount, openAll, seed, unmount } from "./costsHarness";
import { en, load } from "./priceKit";

const flush = async () => { for (let i = 0; i < 5; i++) { await nextTick(); await Promise.resolve(); } };
beforeEach(() => { en(); calls.length = 0; reply = () => ({}); });
afterEach(() => { unmount(); closeQuote(); });

describe("an open quote in another currency than today's", () => {
  const openForeign = () => { load("ok"); S.store.quotes = savedQuotes(); openQuote(S.store.quotes[0]!.id); };
  test("Use current settings refuses (today's amounts are in another currency)", () => {
    openForeign();
    S.patchDraft({ currency: "JPY" });
    useCurrentSettings();
    expect(S.store.draft.frozenInput).not.toBeNull();
  });
  test("after Use current settings, a later currency change locks today's printer price and channel fixed fee", async () => {
    seed({ settings: openAll() });
    S.store.quotes = savedQuotes();
    openQuote(S.store.quotes[0]!.id);
    S.patchDraft({ currency: S.liveCurrency.value });
    useCurrentSettings();
    expect(S.store.draft.frozenInput).toBeNull();
    S.patchDraft({ currency: "JPY" });
    await flush();
    expect(field(mount(MachineSection), t("field.printerPrice")).readOnly).toBe(true);
    expect(field(mount(SalesSection), t("field.fixedFee")).readOnly).toBe(true);
  });
});
