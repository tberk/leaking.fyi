/**
 * The languages a port speaks, each named in itself. A port's pages speak its
 * language, which the founder of a port picks at the harbour office; the apex
 * and the operator host speak English.
 */
export const PORT_LANGUAGES = {
  en: 'English',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  nl: 'Nederlands',
} as const

export type PortLanguage = keyof typeof PORT_LANGUAGES

/** The language of every host that is no port: the apex, the operator host and uncharted waters. */
export const SEA_LANGUAGE: PortLanguage = 'en'

export function isPortLanguage(value: unknown): value is PortLanguage {
  return typeof value === 'string' && Object.hasOwn(PORT_LANGUAGES, value)
}

/** Show a change of language before a visitor chooses a destination. */
export function portLabel({ name, language }: { name: string, language: PortLanguage }): string {
  return language === SEA_LANGUAGE ? name : `${name} · ${PORT_LANGUAGES[language]}`
}

/** The language a host speaks: its port's, or English on a host that is no port. */
export function languageOf(port: { public: { language?: unknown } } | null | undefined): PortLanguage {
  const language = port?.public.language
  return isPortLanguage(language) ? language : SEA_LANGUAGE
}

/**
 * Which form of a plural message to use, for languages whose rule is not
 * vue-i18n's default. Messages here have two forms, one and many, as in
 * "1 coin | 2 coins"; English, German, Spanish and Dutch say "0 coins", while
 * French counts none as one: "0 pièce".
 */
export const PLURAL_RULES: Partial<Record<PortLanguage, (choice: number, choicesLength: number) => number>> = {
  fr: (choice, choicesLength) => Math.min(Math.abs(choice) < 2 ? 0 : 1, choicesLength - 1),
}
