import { describe, expect, it } from 'vitest'
import {
  cryptoRandomIndex,
  generateCaptainName,
  isCaptainName,
  NAME_ADJECTIVES,
  NAME_NOUNS,
  rerollCaptainName,
} from '../../shared/utils/captain-names'

/** A random source that returns the given indexes in turn. */
function sequence(...indexes: number[]) {
  let call = 0
  return () => indexes[call++ % indexes.length]!
}

describe('the word lists', () => {
  it.each([['adjectives', NAME_ADJECTIVES], ['nouns', NAME_NOUNS]] as const)('hold %s of one capitalised word each, without repeats', (_, words) => {
    expect(new Set(words).size).toBe(words.length)
    for (const word of words)
      expect(word).toMatch(/^[A-Z][a-z]+$/)
  })
})

describe('generateCaptainName', () => {
  it('takes a word from each list', () => {
    expect(generateCaptainName(sequence(6, 9))).toBe('Briny Cormorant')
    expect(generateCaptainName(sequence(0, NAME_NOUNS.length - 1))).toBe(`${NAME_ADJECTIVES[0]} ${NAME_NOUNS.at(-1)}`)
  })

  it('makes names the server accepts', () => {
    for (let i = 0; i < 200; i++)
      expect(isCaptainName(generateCaptainName())).toBe(true)
  })
})

describe('rerollCaptainName', () => {
  it('draws again until the name changes', () => {
    expect(rerollCaptainName('Briny Cormorant', sequence(6, 9, 6, 9, 38, 21))).toBe('Salty Gull')
  })
})

describe('isCaptainName', () => {
  it('accepts a name made of the word lists', () => {
    expect(isCaptainName('Salty Gull')).toBe(true)
  })

  it.each([
    ['another spelling', 'salty gull'],
    ['words in the wrong order', 'Gull Salty'],
    ['a word from no list', 'Salty Pirate'],
    ['a third word', 'Salty Gull Jr'],
    ['extra spaces', 'Salty  Gull'],
    ['a leading space', ' Salty Gull'],
    ['markup', '<b>Salty</b> Gull'],
    ['an empty string', ''],
  ])('refuses %s', (_, value) => {
    expect(isCaptainName(value)).toBe(false)
  })

  it.each([null, undefined, 42, ['Salty', 'Gull'], { name: 'Salty Gull' }])('refuses %j, which is no string', (value) => {
    expect(isCaptainName(value)).toBe(false)
  })
})

describe('cryptoRandomIndex', () => {
  it('stays within its range', () => {
    for (const max of [1, 3, 64, 1000]) {
      for (let i = 0; i < 100; i++) {
        const index = cryptoRandomIndex(max)
        expect(Number.isInteger(index) && index >= 0 && index < max).toBe(true)
      }
    }
  })
})
