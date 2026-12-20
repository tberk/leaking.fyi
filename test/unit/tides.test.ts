import { describe, expect, it } from 'vitest'
import { tideAt } from '../../shared/utils/tides'

describe('the harbour gauge', () => {
  const time = Date.parse('2026-12-19T23:59:00Z')
  const tide = tideAt('saltwick', time)

  it('uses the port, the observation time and one curve for all readings', () => {
    expect(tide.nextHigh).not.toBe(tideAt('gullhaven', time).nextHigh)
    expect(tide.nextHigh).toBeGreaterThan(time)
    expect(tide.levelAfter(0)).toBe(tide.metres)
    expect(tide.levelAfter(1)).toBeCloseTo(tideAt('saltwick', time + 3_600_000).metres)
    expect(tide.rising).toBe(tide.levelAfter(0.01) > tide.metres)
  })

  it('turns at high water and gives the next high even across midnight', () => {
    const high = tideAt('saltwick', tide.nextHigh)
    expect(high.knots).toBeCloseTo(0)
    expect(high.metres).toBeGreaterThan(tide.metres)
    expect(high.nextHigh - tide.nextHigh).toBe(745 * 60_000)
    expect(tideAt('saltwick', tide.nextHigh - 1).rising).toBe(true)
    expect(tideAt('saltwick', tide.nextHigh + 1).rising).toBe(false)
  })
})
