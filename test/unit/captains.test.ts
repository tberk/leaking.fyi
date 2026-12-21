import { describe, expect, it } from 'vitest'
import { unitsAboard, voyagesLeft } from '../../shared/utils/captains'

describe('ship totals', () => {
  it('counts all goods in a partially filled hold', () => {
    expect(unitsAboard({})).toBe(0)
    expect(unitsAboard({ wool: 0, iron: 3, salt: 8 })).toBe(11)
  })

  it('uses the captain’s daily allowance and never shows a negative balance', () => {
    expect(voyagesLeft({ voyagesPerDay: 5, voyages: 2 })).toBe(3)
    expect(voyagesLeft({ voyagesPerDay: 5, voyages: 5 })).toBe(0)
    expect(voyagesLeft({ voyagesPerDay: 5, voyages: 6 })).toBe(0)
  })
})
