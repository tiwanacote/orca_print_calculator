// Dev harness entry: installs the fake host when the real window.orca is absent. `?state=`, `?theme=dark|light`, `?lang=en|pt-BR|es|de|zh-CN|pl|ru`.
import { createMockHost } from "./host";
import type { OwnValues } from "./own";
import { isScenario } from "./scenarios";

/** Your own values, when the file is there (own.ts). */
const own = Object.values(import.meta.glob<{ default: OwnValues }>("./own.local.json", { eager: true }))[0]?.default;

export function installDevHost(): void {
  const q = new URLSearchParams(window.location.search);
  const theme = q.get("theme") === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-orca-theme", theme);
  if (window.orca) return;
  const state = q.get("state");
  window.orca = createMockHost(isScenario(state) ? state : "ok", own);
}
