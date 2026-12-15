import { readFileSync } from 'node:fs'
import { createI18n } from 'vue-i18n'
import type { PortLanguage } from '../shared/utils/languages'
import { PLURAL_RULES, PORT_LANGUAGES } from '../shared/utils/languages'

/** The messages of every language, as the app loads them from `i18n/locales`. */
export const MESSAGES = Object.fromEntries(Object.keys(PORT_LANGUAGES).map(language => [
  language,
  JSON.parse(readFileSync(new URL(`../i18n/locales/${language}.json`, import.meta.url), 'utf8')) as Record<string, unknown>,
])) as Record<PortLanguage, Record<string, unknown>>

/**
 * The `t` of a page in `language`, with the app's messages and plural rules,
 * to tell what a page in that language says.
 */
export function translator(language: PortLanguage) {
  const i18n = createI18n({ legacy: false, locale: language, fallbackLocale: false, messages: MESSAGES, pluralRules: PLURAL_RULES, missingWarn: false, fallbackWarn: false })
  return i18n.global.t
}

/** Text as Vue writes it into a page's HTML. */
export function inHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll('\'', '&#39;')
}
