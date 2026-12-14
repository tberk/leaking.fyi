import { describe, expect, it } from 'vitest'
import { readTurnedAway, turnedAwayPath } from '../../shared/utils/docking'

describe('the address of a ticket turned away', () => {
  it('holds the reason, and the port for a ticket of this server that names one', () => {
    expect(turnedAwayPath({ docking: 'expired', from: 'saltwick' })).toBe('/turned-away?reason=expired&from=saltwick')
    expect(turnedAwayPath({ docking: 'elsewhere', from: 'saltwick' })).toBe('/turned-away?reason=elsewhere&from=saltwick')
    expect(turnedAwayPath({ docking: 'used' })).toBe('/turned-away?reason=used')
  })

  it('names no port for a refusal that does not tell one', () => {
    expect(turnedAwayPath({ docking: 'invalid', from: 'saltwick' })).toBe('/turned-away?reason=invalid')
  })

  it('reads back what it wrote', () => {
    for (const notice of [{ docking: 'expired', from: 'saltwick' }, { docking: 'closed' }] as const) {
      const query = Object.fromEntries(new URL(turnedAwayPath(notice), 'http://port.invalid').searchParams)
      expect(readTurnedAway(query)).toEqual(notice)
    }
  })

  it('reads nothing but a known reason, and a port id', () => {
    expect(readTurnedAway({})).toBeNull()
    expect(readTurnedAway({ reason: 'lost' })).toBeNull()
    expect(readTurnedAway({ reason: 'toString' })).toBeNull()
    expect(readTurnedAway({ reason: ['used', 'expired'] })).toBeNull()
    expect(readTurnedAway({ reason: 'expired', from: '<b>x</b>' })).toEqual({ docking: 'expired' })
    expect(readTurnedAway({ reason: 'expired', from: ['saltwick'] })).toEqual({ docking: 'expired' })
    expect(readTurnedAway({ reason: 'used', from: 'saltwick' })).toEqual({ docking: 'used' })
  })
})
