// The dev page with your own values (mock/own.ts): they go over any scenario, and without them a scenario is as it was.
import { expect, test } from "vitest";
import { spoolman } from "../src/mock/fixtures";
import { ownSpoolman, ownState } from "../src/mock/own";
import { buildScenario } from "../src/mock/scenarios";

const own = { currency: "EUR", defaultChannelId: "direct", defaults: { energyPerKwh: "0.5", dailyProfitMinor: 9000 }, printer: { acquisitionMinor: 100000, lifetimeHours: 1000 }, filamentPerKg: 25 };

test("your values go over the scenario's; what they leave out stays", () => {
  const was = buildScenario("power").state, now = ownState(was, own);
  expect(now.settings).toMatchObject({ currency: "EUR", defaultChannelId: "direct", channels: was.settings!.channels, defaults: { ...was.settings!.defaults, filamentPerKgMinor: 2500, energyPerKwh: "0.5", dailyProfitMinor: 9000 } });
  expect(now.settings!.filaments.map((f) => f.minor)).toEqual(was.settings!.filaments.map((f) => (f.minor === null ? null : 2500)));
  expect(now.settings!.printers["Snapmaker U1"]).toEqual({ ...was.settings!.printers["Snapmaker U1"], acquisitionMinor: 100000, lifetimeHours: 1000 });
  expect(now.plates.flatMap((p) => p.slots.map((s) => s.costPerKg))).toEqual([25, 25, 25]);
  expect(now.quotes!.map((q) => [q.currency, q.input])).toEqual(was.quotes!.map((q) => ["EUR", q.input]));
  const s = ownSpoolman(spoolman(), own);
  expect([s.currency, ...new Set([...s.filaments, ...s.spools].map((x) => x.price))]).toEqual(["EUR", 25]);
});

test("a printer with no price keeps none, and a page with no settings yet too", () => {
  expect(ownState(buildScenario("unknown").state, own).settings!.printers).toEqual(buildScenario("unknown").state.settings!.printers);
  expect(ownState(buildScenario("firstRun").state, own).settings).toBeNull();
});

test("without them everything is the scenario's", () => {
  const { state } = buildScenario("daily");
  expect(ownState(state, {})).toEqual(state);
  expect(ownSpoolman(spoolman(), {})).toEqual(spoolman());
});
