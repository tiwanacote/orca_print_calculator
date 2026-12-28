import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vitest/config";
import { viteSingleFile } from "vite-plugin-singlefile";
import english from "./src/i18n/catalog.ts";
import { languages } from "./src/i18n/languages.ts";

// The page carries English as plain data; every other language is a file next to it, i18n/<code>.json, which scripts/build.py
// ships in the package and the host sends when it is chosen. The page has a size limit (docs/release.md "Size limits").
const languageFiles: Plugin = {
  name: "opc-languages",
  apply: "build",
  load(id) {
    if (id.endsWith("/src/i18n/catalog.ts")) return `export default ${JSON.stringify(english)}`;
  },
  generateBundle() {
    for (const [code, texts] of Object.entries(languages)) this.emitFile({ type: "asset", fileName: `i18n/${code}.json`, source: JSON.stringify(texts) });
  },
};

// The shared components are imported through their index, which also names the ones this page never uses: their styles are side
// effects, so without this every shared component's CSS (46 kB) would ship. A plugin says it, because the build option for it
// (treeshake.moduleSideEffects) is never asked with Vite 8.
const usedOnly: Plugin = {
  name: "opc-used-only",
  apply: "build",
  transform: {
    order: "post",
    handler: (code, id) => (/\/ui-foundation\/src\/components\/[^/?]+\.vue$/.test(id) ? { code, map: null, moduleSideEffects: false } : null),
  },
};

// The shipped single file may run only its own inline script and style, show data: images, load its embedded data: font and talk to nothing.
// Build only: the dev server needs /@vite/client and a websocket, which this policy forbids.
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'";
const csp = (): Plugin => ({
  name: "opc-csp",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html) {
      // Fail the build, never ship without the policy: a changed <head> tag must not turn this into a silent no-op.
      if (!/<head[\s>]/.test(html)) throw new Error("opc-csp: no <head> in index.html, cannot add the Content-Security-Policy");
      return html.replace(/<head([^>]*)>/, `<head$1>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  },
});

export default defineConfig({
  // tailwindcss() compiles the foundation's base.css, in the unit tests too (Vitest shares this file). It goes before vue().
  plugins: [tailwindcss(), languageFiles, vue(), usedOnly, viteSingleFile(), csp()],
  // The foundation's primitives are <script setup> components and this app has no Options API of its own: that path of Vue is left out. No devtools in the single file.
  define: { __VUE_OPTIONS_API__: false, __VUE_PROD_DEVTOOLS__: false, __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false },
  // cssTarget is Tailwind CSS 4's floor: with safari14 for CSS, logical properties would be rewritten into :lang() pairs.
  build: { target: "safari14", cssTarget: ["chrome111", "safari16.4"] },
  // The page tests boot the whole app in jsdom (~2-3 s each on an idle machine). Under heavy load the 5 s default timed them out, and
  // a timed-out test keeps running in the background: its setLanguage() then landed in the next test ("expected 'es' to be 'de'").
  test: { environment: "jsdom", include: ["tests/**/*.test.ts"], setupFiles: ["tests/setup.ts"], testTimeout: 30_000, hookTimeout: 30_000, coverage: {
      // The whole app layer, not just the engine. Excluded: the dev harness, pure data (the es/de/zh-CN/pl/ru string tables, types), the entry file.
      include: ["src/**/*.ts", "src/**/*.vue"],
      exclude: ["src/mock/**", "src/i18n/{es,de,zh-CN,pl,ru}.ts", "src/state/types.ts", "src/main.ts", "src/env.d.ts"],
      reporter: ["text-summary", "text"],
      thresholds: { branches: 80, lines: 85 },
    },
    // The primitives must share the app's Vue instance, or template refs and hooks of their components never connect.
    server: { deps: { inline: [/reka-ui/, /@orca-plugins\/ui-foundation/] } },
  },
});
