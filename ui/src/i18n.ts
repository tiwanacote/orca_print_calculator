// t(key, params) over flat dictionaries, one per language (docs/ux.md §8). Reactive on `lang`.
// Plurals: when params.n is a number and `${key}_other` exists, Intl.PluralRules picks the form (`_one`, Polish and Russian `_few` /
// `_many`); a form the language does not have reads `_other`.
// A key missing in a language falls back to en; missing in en renders the key (warns once in dev).
// Only English is in the page. state/language.ts gets the texts of the others from the host and hands them to addLanguage().
import { reactive, shallowReactive } from "vue";
import en from "./i18n/catalog";

export const LOCALES = ["en", "pt-BR", "es", "de", "zh-CN", "pl", "ru", "it"] as const;
export type Locale = (typeof LOCALES)[number];
export type Lang = "auto" | Locale;
export type Params = Record<string, string | number>;

export type Texts = Record<string, string>;
const dicts = shallowReactive<Partial<Record<Locale, Texts>>>({ en });
/** BCP 47 tag each language formats numbers, money and dates with. */
const INTL: Record<Locale, string> = { en: "en-US", "pt-BR": "pt-BR", es: "es", de: "de-DE", "zh-CN": "zh-CN", pl: "pl-PL", ru: "ru-RU", it: "it-IT" };
/** Language part of an OrcaSlicer code ("zh_CN", "pt_BR", "pl_PL", "de") or a browser tag ("es-MX"). Traditional Chinese reads the Simplified text. */
const BY_LANGUAGE = new Map<string, Locale>([["pt", "pt-BR"], ["es", "es"], ["de", "de"], ["zh", "zh-CN"], ["pl", "pl"], ["ru", "ru"], ["it", "it"]]);
/** `locale` is on screen; `wanted` is the one the setting stands for, which differs while its texts are on their way. */
const state = reactive({ locale: "en" as Locale, wanted: "en" as Locale });
const warned = new Set<string>();

export const isLocale = (v: unknown): v is Locale => (LOCALES as readonly unknown[]).includes(v);

/** saved setting -> host locale -> en. */
export function resolveLocale(pref: Lang | null | undefined, hostLocale?: string): Locale {
  if (isLocale(pref)) return pref;
  return BY_LANGUAGE.get((hostLocale ?? "").trim().toLowerCase().split(/[-_]/)[0]!) ?? "en";
}

export function hostLocale(): string {
  return typeof navigator === "undefined" ? "en" : navigator.language || "en";
}

/** The language `pref` stands for. It is on screen at once when its texts are here, else as soon as addLanguage() brings them. */
export function setLocale(pref: Lang | null | undefined, appLanguage?: string | null): Locale {
  const language = typeof appLanguage === "string" ? appLanguage.trim() : "";
  state.wanted = resolveLocale(pref, language || hostLocale());
  show();
  return state.wanted;
}
export const hasLanguage = (locale: Locale): boolean => locale in dicts;
export function addLanguage(locale: Locale, texts: Texts): void {
  dicts[locale] = texts;
  show();
}
function show(): void {
  if (!hasLanguage(state.wanted)) return;
  state.locale = state.wanted;
  if (typeof document !== "undefined") document.documentElement.lang = state.locale;
}
/** The chosen language is not on screen yet. */
export const languagePending = (): boolean => state.wanted !== state.locale;

export const currentLocale = (): Locale => state.locale;
/** BCP 47 tag for Intl formatting. */
export const intlLocale = (): string => INTL[state.locale];

const fill = (s: string, params?: Params): string =>
  params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s;

function pick(key: string, params: Params | undefined, dict: Record<string, string>): string | undefined {
  const n = params?.n;
  if (typeof n === "number" && `${key}_other` in dict) {
    return dict[`${key}_${new Intl.PluralRules(intlLocale()).select(n)}`] ?? dict[`${key}_other`];
  }
  return dict[key];
}

export function t(key: string, params?: Params): string {
  const hit = pick(key, params, dicts[state.locale] ?? en) ?? pick(key, params, en);
  if (hit === undefined) {
    if (import.meta.env?.DEV && !warned.has(key)) {
      warned.add(key);
      console.warn(`i18n: missing key ${key}`);
    }
    return key;
  }
  return fill(hit, params);
}
