import { describe, expect, it } from 'vitest'
import { displayPortName, generatePortName, isPortName, PORT_NAME_HEADS, PORT_NAME_TAILS, rerollPortName } from '../../shared/utils/port-names'
import { FOUNDED_PORTS_LIMIT } from '../../shared/utils/harbour-office'

/** A random source that returns the given indexes in turn. */
function sequence(...indexes: number[]) {
  let call = 0
  return () => indexes[call++ % indexes.length]!
}

describe('the names of founded ports', () => {
  it.each([['heads', PORT_NAME_HEADS], ['tails', PORT_NAME_TAILS]] as const)('hold %s of lower case letters, without repeats', (_, words) => {
    expect(new Set(words).size).toBe(words.length)
    for (const word of words)
      expect(word).toMatch(/^[a-z]+$/)
  })

  it('make each name one way only, so no two picks give one host', () => {
    const names = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail))
    expect(new Set(names).size).toBe(names.length)
  })

  it('make a few thousand names, far more than the sea holds founded ports, and every one a host label', () => {
    // Names of ports that are gone rest for 30 days, so the lists must outlast
    // a month of ports coming and going, not only the ports at sea at once.
    expect(PORT_NAME_HEADS.length * PORT_NAME_TAILS.length).toBeGreaterThanOrEqual(3000)
    expect(PORT_NAME_HEADS.length * PORT_NAME_TAILS.length).toBeGreaterThan(10 * FOUNDED_PORTS_LIMIT)
    for (const head of PORT_NAME_HEADS) {
      for (const tail of PORT_NAME_TAILS)
        expect(head + tail).toMatch(/^[a-z]{1,63}$/)
    }
  })

  it('draws a head and a tail', () => {
    expect(generatePortName(sequence(0, 0))).toBe('alderbay')
    expect(generatePortName(sequence(37, 21))).toBe('mistholm')
  })

  it('rerolls to another name, and none of those taken', () => {
    expect(rerollPortName('alderbay', new Set(['ashbay']), sequence(0, 0, 2, 0, 2, 7))).toBe('ashcombe')
  })

  it('keep every name the lists made before they grew, so founded ports keep theirs', () => {
    for (const name of ['amberby', 'mistholm', 'wrackwick', 'ashcombe', 'saltwick'])
      expect(isPortName(name)).toBe(true)
  })

  it('accepts only a head and a tail, exactly as the lists spell them', () => {
    expect(isPortName('mistholm')).toBe(true)
    expect(isPortName('Mistholm')).toBe(false)
    expect(isPortName('mist')).toBe(false)
    expect(isPortName('holm')).toBe(false)
    expect(isPortName('mistholmholm')).toBe(false)
    expect(isPortName('www')).toBe(false)
    expect(isPortName('harbourmaster')).toBe(false)
    expect(isPortName('mist-holm')).toBe(false)
    expect(isPortName(42)).toBe(false)
  })

  it('shows a name with a capital', () => {
    expect(displayPortName('mistholm')).toBe('Mistholm')
  })
})
