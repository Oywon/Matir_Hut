import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import bn from './bn.json'
import en from './en.json'

export const LANGUAGE_STORAGE_KEY = 'swachchhohat_lang'
export const SUPPORTED_LANGUAGES = ['bn', 'en'] as const
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]

function isSupportedLanguage(value: string | null): value is SupportedLanguage {
  return value === 'bn' || value === 'en'
}

export function getStoredLanguage(): SupportedLanguage {
  try {
    const stored = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY) ?? null
    if (isSupportedLanguage(stored)) {
      return stored
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'bn'
}

export function persistLanguage(language: SupportedLanguage): void {
  try {
    globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, language)
  } catch {
    // Ignore storage access errors in restricted environments
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language
  }
}

const initialLanguage = getStoredLanguage()
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLanguage
}

void i18n
  .use(initReactI18next)
  .init({
    resources: {
      bn: { translation: bn },
      en: { translation: en },
    },
    lng: initialLanguage,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  })

i18n.on('languageChanged', (lng) => {
  if (isSupportedLanguage(lng)) {
    persistLanguage(lng)
  }
})

export default i18n
