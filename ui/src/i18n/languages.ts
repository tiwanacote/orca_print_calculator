// Every language but English, by its code. Never imported by the page: the build writes each one to i18n/<code>.json (vite.config.ts),
// scripts/build.py ships those files next to the page, and the host sends the one that is chosen (bridge `get_language`).
// WebView2 refuses a page over 2 MB (docs/release.md "Size limits"); this way a new language adds nothing to it.
import { de } from "./de.ts";
import { es } from "./es.ts";
import { it } from "./it.ts";
import { column } from "./messages.ts";
import { pl } from "./pl.ts";
import { ru } from "./ru.ts";
import { zhCN } from "./zh-CN.ts";

export const languages = { "pt-BR": column(1), es, de, "zh-CN": zhCN, pl, ru, it } satisfies Record<string, Record<string, string>>;
