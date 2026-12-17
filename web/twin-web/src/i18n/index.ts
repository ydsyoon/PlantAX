import i18next, { type i18n } from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en";
import { ko } from "./ko";

export const SUPPORTED_LANGUAGES = ["ko", "en"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
export const LANGUAGE_STORAGE_KEY = "plantax.twin.lang";

export function initialLanguage(storage: Pick<Storage, "getItem"> | undefined): Language {
  const stored = storage?.getItem(LANGUAGE_STORAGE_KEY);
  return stored === "en" ? "en" : "ko";
}

export function createI18n(language: Language): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    lng: language,
    fallbackLng: "ko",
    resources: { ko: { translation: ko }, en: { translation: en } },
    interpolation: { escapeValue: false },
    initAsync: false
  });
  return instance;
}
