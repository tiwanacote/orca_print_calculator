// The language on screen. The page carries only English; the texts of the others are files in the plugin's package, and the host
// sends one the first time it is needed. Until it arrives, or if it cannot be read, the page stays in the language it shows.
import { showToast } from "@orca-plugins/ui-foundation/src/components";
import { BridgeError, call, errorCode } from "../bridge";
import { failText } from "../hostError";
import { addLanguage, hasLanguage, setLocale, t, type Lang, type Locale } from "../i18n";

const asked = new Map<Locale, Promise<void>>();
/** Not asked for again by every change of a setting: only when a language is picked, or from the notice. */
const failed = new Set<Locale>();
export const askAgain = (): void => failed.clear();

/** Shows the language the setting stands for. Resolves once its texts are here, or could not be had; never rejects.
 * `quiet`: a failure is not told, because the page already says OrcaSlicer cannot be reached. */
export function followLanguage(pref: Lang | null | undefined, appLanguage?: string | null, quiet = false): Promise<void> {
  const locale = setLocale(pref, appLanguage);
  return hasLanguage(locale) || failed.has(locale) ? Promise.resolve() : load(locale, quiet);
}

function load(locale: Locale, quiet = false): Promise<void> {
  const running = asked.get(locale);
  if (running) return running;
  const p = fetchTexts(locale, quiet).finally(() => asked.delete(locale));
  asked.set(locale, p);
  return p;
}

async function fetchTexts(locale: Locale, quiet: boolean): Promise<void> {
  try {
    const { texts } = await call("get_language", { language: locale });
    if (!texts || typeof texts !== "object") throw new BridgeError("host_error");
    addLanguage(locale, texts);
  } catch (e) {
    failed.add(locale);
    console.error("get_language", locale, errorCode(e));
    if (!quiet) showToast({
      key: "language", tone: "error", title: failText(t("language.failed"), errorCode(e)),
      action: { label: t("host.tryAgain"), run: () => { failed.delete(locale); void load(locale); } },
    });
  }
}
