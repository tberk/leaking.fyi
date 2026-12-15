import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import type { ChartPoint } from '../../shared/utils/harbour-office'
import { anchorages, FLAG_COLOURS, FOUNDED_PORTS_LIMIT, freeAnchorages, nearestSpot, readFounding, readPortSettings } from '../../shared/utils/harbour-office'

const seeded = seededPorts.map(port => port.public.chart)

describe('the anchorages', () => {
  const spots = anchorages(seeded)

  it('have room for every founded port the sea holds at once', () => {
    expect(spots.length).toBeGreaterThanOrEqual(FOUNDED_PORTS_LIMIT)
  })

  it('lie on the chart, away from its edge and from each other', () => {
    for (const spot of spots) {
      expect(spot.x).toBeGreaterThanOrEqual(60)
      expect(spot.x).toBeLessThanOrEqual(940)
      expect(spot.y).toBeGreaterThanOrEqual(60)
      expect(spot.y).toBeLessThanOrEqual(540)
    }
    expect(new Set(spots.map(spot => `${spot.x},${spot.y}`)).size).toBe(spots.length)
  })

  it('keep clear of the seeded ports and the compass rose', () => {
    for (const spot of spots) {
      for (const port of seeded)
        expect(Math.abs(port.x - spot.x) >= 70 || Math.abs(port.y - spot.y) >= 60).toBe(true)
      expect(Math.hypot(910 - spot.x, 520 - spot.y)).toBeGreaterThanOrEqual(70)
    }
  })

  it('are free until a founded port takes one', () => {
    const taken: ChartPoint[] = [spots[0]!, spots[5]!]
    const free = freeAnchorages(seeded, taken)
    expect(free).toHaveLength(spots.length - 2)
    expect(free).not.toContainEqual(spots[0])
    expect(free).toContainEqual(spots[1])
  })

  it('find the spot nearest where the chart was tapped', () => {
    expect(nearestSpot(spots, { x: 62.4, y: 77 })).toEqual({ x: 60, y: 60 })
    expect(nearestSpot(spots, { x: 81, y: 99 })).toEqual({ x: 100, y: 100 })
    expect(nearestSpot([], { x: 0, y: 0 })).toBeNull()
  })
})

describe('a founding', () => {
  const founding = {
    name: 'mistholm',
    chart: { x: 60, y: 60 },
    produces: ['salt', 'fish'],
    wants: ['tea', 'iron'],
    flag: '#0e7490',
    language: 'de',
    fee: 3,
  }

  it('is read when every field is one of the office\'s picks', () => {
    expect(readFounding(founding)).toEqual(founding)
    expect(readFounding({ ...founding, extra: '<b>' })).toEqual(founding)
    for (const flag of Object.keys(FLAG_COLOURS))
      expect(readFounding({ ...founding, flag })).not.toBeNull()
  })

  it.each([
    ['a typed name', { name: 'pwnd' }],
    ['a name in capitals', { name: 'Mistholm' }],
    ['a point that is not whole', { chart: { x: 60.5, y: 60 } }],
    ['no point', { chart: null }],
    ['one good produced', { produces: ['salt'] }],
    ['three goods wanted', { wants: ['tea', 'iron', 'wool'] }],
    ['a good twice', { produces: ['salt', 'salt'] }],
    ['an unknown good', { produces: ['salt', 'gold'] }],
    ['a good produced and wanted', { wants: ['salt', 'iron'] }],
    ['a colour of its own', { flag: '#000000' }],
    ['an unknown language', { language: 'xx' }],
    ['a language from the prototype', { language: 'toString' }],
    ['a free harbour', { fee: 0 }],
    ['a dear harbour', { fee: 11 }],
    ['a fee in pieces', { fee: 2.5 }],
    ['a fee as text', { fee: '3' }],
  ])('is refused with %s', (_, change) => {
    expect(readFounding({ ...founding, ...change })).toBeNull()
  })

  it('is refused when it is no object', () => {
    expect(readFounding(null)).toBeNull()
    expect(readFounding('mistholm')).toBeNull()
  })
})

describe('readPortSettings', () => {
  it('reads a fee and a flag that are each a pick', () => {
    expect(readPortSettings({ fee: 1, flag: '#b91c1c' })).toEqual({ fee: 1, flag: '#b91c1c' })
    expect(readPortSettings({ fee: 10, flag: '#44403c' })).toEqual({ fee: 10, flag: '#44403c' })
  })

  it('refuses anything else', () => {
    for (const body of [
      null,
      'fee=3',
      [],
      {},
      { fee: 3 },
      { flag: '#b91c1c' },
      { fee: 0, flag: '#b91c1c' },
      { fee: 11, flag: '#b91c1c' },
      { fee: 2.5, flag: '#b91c1c' },
      { fee: '3', flag: '#b91c1c' },
      { fee: 3, flag: '#123456' },
      { fee: 3, flag: 'red' },
      { fee: 3, flag: '#b91c1c', name: 'saltwick' },
      { fee: 3, flag: '#b91c1c', charter: true },
    ])
      expect(readPortSettings(body), JSON.stringify(body)).toBeNull()
  })
})
