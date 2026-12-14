import { describe, expect, it } from 'vitest'
import { waitBeforeMidnight } from '../midnight'

describe('waitBeforeMidnight', () => {
  const at = (time: string) => Date.parse(time)

  it('waits until just past midnight UTC when the work could not finish before it', () => {
    expect(waitBeforeMidnight(30_000, at('2026-12-31T23:59:45Z'))).toBe(16_000)
    expect(waitBeforeMidnight(30_000, at('2026-12-31T23:59:30Z'))).toBe(31_000)
  })

  it('does not wait when the work finishes before midnight, or midnight has just passed', () => {
    expect(waitBeforeMidnight(30_000, at('2026-12-31T23:59:29Z'))).toBe(0)
    expect(waitBeforeMidnight(30_000, at('2027-01-01T00:00:00Z'))).toBe(0)
    expect(waitBeforeMidnight(30_000, at('2027-01-01T12:00:00Z'))).toBe(0)
  })
})
