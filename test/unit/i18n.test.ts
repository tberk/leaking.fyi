import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { coinsAmount, describeTrade, rumourAge, rumourText } from '../../app/utils/sea-text'
import { seededPorts } from '../../server/data/sea'
import { FLAG_COLOURS } from '../../shared/utils/harbour-office'
import { GOODS } from '../../shared/utils/goods'
import { isPortLanguage, languageOf, PORT_LANGUAGES, SEA_LANGUAGE } from '../../shared/utils/languages'
import type { PortLanguage } from '../../shared/utils/languages'
import { MESSAGES, translator } from '../i18n'

const LANGUAGES = Object.keys(PORT_LANGUAGES) as PortLanguage[]

/** Every message of a language, by its dotted key. */
function flatten(messages: Record<string, unknown>, prefix = ''): Map<string, string> {
  const flat = new Map<string, string>()
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === 'string')
      flat.set(`${prefix}${key}`, value)
    else
      for (const [inner, text] of flatten(value as Record<string, unknown>, `${prefix}${key}.`))
        flat.set(inner, text)
  }
  return flat
}

/** The placeholders a message fills, in every plural form. */
function placeholders(message: string): string[] {
  return [...new Set([...message.matchAll(/\{(\w+)\}/g)].map(match => match[1]!))].sort()
}

const english = flatten(MESSAGES.en)

describe('the languages of the sea', () => {
  it('has a messages file for each language a port can speak, and no other', () => {
    const files = readdirSync(new URL('../../i18n/locales', import.meta.url)).sort()
    expect(files).toEqual(LANGUAGES.map(language => `${language}.json`).sort())
  })

  it.each(LANGUAGES)('says in %s everything English says, with the same placeholders and plural forms', (language) => {
    const messages = flatten(MESSAGES[language])
    expect([...messages.keys()].sort()).toEqual([...english.keys()].sort())
    for (const [key, text] of english) {
      const translated = messages.get(key)!
      expect(translated.trim(), key).not.toBe('')
      // A plural message's forms each name what the English ones name, apart
      // from the count a form may spell out ("one ship").
      expect(placeholders(translated).filter(name => name !== 'n'), key).toEqual(placeholders(text).filter(name => name !== 'n'))
      expect(translated.split(' | ').length, key).toBe(text.split(' | ').length)
      // `@` starts a linked message in vue-i18n, which no message here is.
      expect(translated, key).not.toContain('@')
    }
  })

  it.each(LANGUAGES)('names every good and flag colour in %s', (language) => {
    const t = translator(language)
    for (const good of Object.keys(GOODS)) {
      expect(t(`goods.${good}`)).not.toBe(`goods.${good}`)
      expect(t(`goodsInText.${good}`)).not.toBe(`goodsInText.${good}`)
    }
    for (const colour of Object.values(FLAG_COLOURS))
      expect(t(`flags.${colour}`)).not.toBe(`flags.${colour}`)
  })

  it('gives the seeded ports two English and one each of the other languages, and the far island and the bay English', () => {
    const spoken = seededPorts.map(port => port.public.language).sort()
    expect(spoken).toEqual(['de', 'en', 'en', 'en', 'en', 'es', 'fr', 'nl'])
    expect(Object.fromEntries(seededPorts.map(port => [port.id, port.public.language]))).toEqual({
      saltwick: 'en',
      brinmouth: 'en',
      kelpford: 'de',
      tidemoor: 'fr',
      foamwell: 'es',
      gullhaven: 'nl',
      farisle: 'en',
      calmcove: 'en',
    })
  })

  it('speaks a port\'s language on its host, and English on any host that is no port', () => {
    expect(languageOf({ public: { language: 'de' } })).toBe('de')
    expect(languageOf({ public: { language: 'nl' } })).toBe('nl')
    expect(languageOf(null)).toBe(SEA_LANGUAGE)
    expect(languageOf(undefined)).toBe('en')
    // A tenant cached before ports had a language, or one from elsewhere.
    expect(languageOf({ public: {} })).toBe('en')
    expect(languageOf({ public: { language: 'xx' } })).toBe('en')
    expect(languageOf({ public: { language: 'toString' } })).toBe('en')
    expect(isPortLanguage('fr')).toBe(true)
    expect(isPortLanguage('constructor')).toBe(false)
  })
})

describe('sentences told from what the API answers', () => {
  it('tells a trade in each language', () => {
    const trade = { side: 'buy', units: 3, good: 'fish', total: 12 } as const
    expect(describeTrade(translator('en'), trade)).toBe('Bought 3 fish for 12 coins')
    expect(describeTrade(translator('de'), trade)).toBe('3 Einheiten Fisch für 12 Münzen gekauft')
    expect(describeTrade(translator('fr'), trade)).toBe('Achat de 3 unités de poisson pour 12 pièces')
    expect(describeTrade(translator('es'), trade)).toBe('Compra de 3 unidades de pescado por 12 monedas')
    expect(describeTrade(translator('nl'), trade)).toBe('3 eenheden vis gekocht voor 12 munten')
    expect(describeTrade(translator('de'), { side: 'sell', units: 1, good: 'iron', total: 1 })).toBe('1 Einheit Eisen für 1 Münze verkauft')
  })

  it('counts coins by each language\'s rule, French counting none as one', () => {
    expect(coinsAmount(translator('en'), 0)).toBe('0 coins')
    expect(coinsAmount(translator('en'), 1)).toBe('1 coin')
    expect(coinsAmount(translator('fr'), 0)).toBe('0 pièce')
    expect(coinsAmount(translator('fr'), 1)).toBe('1 pièce')
    expect(coinsAmount(translator('fr'), 2)).toBe('2 pièces')
    expect(coinsAmount(translator('nl'), 0)).toBe('0 munten')
  })

  it('tells a rumour and its age in each language', () => {
    const rumour = { name: 'Kelpford', good: 'fish', side: 'buy', price: 6 } as const
    expect(rumourText(translator('de'), rumour)).toBe('In Kelpford kostet Fisch 6 Münzen pro Einheit.')
    expect(rumourText(translator('fr'), { ...rumour, side: 'sell' })).toBe('À Kelpford, on paie 6 pièces l\'unité de poisson.')
    expect(rumourText(translator('es'), { ...rumour, price: null })).toBe('En Kelpford, no queda pescado.')
    expect(rumourText(translator('nl'), rumour)).toBe('In Kelpford kost vis 6 munten per eenheid.')
    expect(rumourAge(translator('de'), 0)).toBe('gerade eben gehört')
    expect(rumourAge(translator('fr'), 5)).toBe('entendue il y a 5 min')
    expect(rumourAge(translator('es'), 125)).toBe('oído hace 2 h')
  })

  it.each(LANGUAGES)('fills every message in %s without leaving a placeholder', (language) => {
    const t = translator(language)
    for (const [key, text] of english) {
      const values = Object.fromEntries(placeholders(text).map(name => [name, name === 'n' ? 2 : `[${name}]`]))
      const told = text.includes(' | ') ? t(key, values, 2) : t(key, values)
      expect(told, key).not.toMatch(/\{\w+\}/)
      expect(told, key).not.toBe(key)
    }
  })
})
