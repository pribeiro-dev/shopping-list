import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import en from "./locales/en.json";
import zh from "./locales/zh.json";
import hi from "./locales/hi.json";
import es from "./locales/es.json";
import ar from "./locales/ar.json";
import fr from "./locales/fr.json";
import bn from "./locales/bn.json";
import pt from "./locales/pt.json";
import ru from "./locales/ru.json";
import ur from "./locales/ur.json";
import id from "./locales/id.json";
import de from "./locales/de.json";
import ja from "./locales/ja.json";
import pcm from "./locales/pcm.json";
import mr from "./locales/mr.json";
import te from "./locales/te.json";
import tr from "./locales/tr.json";
import ta from "./locales/ta.json";
import yue from "./locales/yue.json";
import vi from "./locales/vi.json";

// Top 20 by total speakers (Ethnologue). Order here drives the Settings list.
export const SUPPORTED_LANGUAGES = [
  "en", "zh", "hi", "es", "ar", "fr", "bn", "pt", "ru", "ur",
  "id", "de", "ja", "pcm", "mr", "te", "tr", "ta", "yue", "vi",
] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

// Native names (endonyms), shown in the language picker regardless of UI language.
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  zh: "中文",
  hi: "हिन्दी",
  es: "Español",
  ar: "العربية",
  fr: "Français",
  bn: "বাংলা",
  pt: "Português",
  ru: "Русский",
  ur: "اردو",
  id: "Bahasa Indonesia",
  de: "Deutsch",
  ja: "日本語",
  pcm: "Naijá",
  mr: "मराठी",
  te: "తెలుగు",
  tr: "Türkçe",
  ta: "தமிழ்",
  yue: "廣東話",
  vi: "Tiếng Việt",
};

// Right-to-left scripts.
const RTL_LANGUAGES = new Set<Language>(["ar", "ur"]);

export const resources = {
  en: { translation: en },
  zh: { translation: zh },
  hi: { translation: hi },
  es: { translation: es },
  ar: { translation: ar },
  fr: { translation: fr },
  bn: { translation: bn },
  pt: { translation: pt },
  ru: { translation: ru },
  ur: { translation: ur },
  id: { translation: id },
  de: { translation: de },
  ja: { translation: ja },
  pcm: { translation: pcm },
  mr: { translation: mr },
  te: { translation: te },
  tr: { translation: tr },
  ta: { translation: ta },
  yue: { translation: yue },
  vi: { translation: vi },
} as const;

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: "en",
    supportedLngs: SUPPORTED_LANGUAGES as unknown as string[],
    nonExplicitSupportedLngs: true, // pt-BR -> pt, en-US -> en, etc.
    interpolation: { escapeValue: false },
    detection: {
      // Used only before login; once signed in we switch to the account's
      // saved language. The detector caches the choice in localStorage.
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
    },
    react: { useSuspense: false },
  });

// Keep <html lang> and text direction in sync for accessibility and RTL scripts.
function applyHtmlAttrs(lng: string) {
  const base = (lng.split("-")[0] as Language) ?? "en";
  document.documentElement.lang = lng;
  document.documentElement.dir = RTL_LANGUAGES.has(base) ? "rtl" : "ltr";
}
applyHtmlAttrs(i18n.resolvedLanguage ?? "en");
i18n.on("languageChanged", applyHtmlAttrs);

export default i18n;
