import { describe, expect, it } from 'vitest'
import { createRateLimiter, SIGN_ON_LIMIT, TICKET_LIMIT } from '../../server/utils/rate-limits'

describe('the limits of the sea', () => {
  it('are 10 sign-ons an hour and 30 tickets a minute', () => {
    expect(SIGN_ON_LIMIT).toEqual({ limit: 10, windowMs: 3_600_000 })
    expect(TICKET_LIMIT).toEqual({ limit: 30, windowMs: 60_000 })
  })
})

describe('createRateLimiter', () => {
  const start = 1_000_000

  it('allows the limit within the window, then refuses, saying how long to wait', () => {
    const limiter = createRateLimiter({ limit: 3, windowMs: 60_000 })
    for (let i = 0; i < 3; i++)
      expect(limiter.take('a', start + i * 1000)).toEqual({ allowed: true })
    expect(limiter.take('a', start + 10_000)).toEqual({ allowed: false, retryAfter: 50 })
  })

  it('counts each key on its own', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 })
    expect(limiter.take('a', start).allowed).toBe(true)
    expect(limiter.take('b', start).allowed).toBe(true)
    expect(limiter.take('a', start).allowed).toBe(false)
  })

  it('slides: a request allows another once it is a window old', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 })
    limiter.take('a', start)
    limiter.take('a', start + 30_000)
    expect(limiter.take('a', start + 59_999).allowed).toBe(false)
    expect(limiter.take('a', start + 60_000).allowed).toBe(true)
    // The request at +30s still counts until +90s.
    expect(limiter.take('a', start + 60_001)).toEqual({ allowed: false, retryAfter: 30 })
  })

  it('does not count refused requests', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 })
    limiter.take('a', start)
    for (let i = 1; i < 50; i++)
      limiter.take('a', start + i * 1000)
    expect(limiter.take('a', start + 60_000).allowed).toBe(true)
  })

  it('waits at least a second', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 })
    limiter.take('a', start)
    expect(limiter.take('a', start + 59_999)).toEqual({ allowed: false, retryAfter: 1 })
  })

  it('forgets keys whose window has passed', () => {
    const limiter = createRateLimiter({ limit: 5, windowMs: 60_000 })
    for (let i = 0; i < 100; i++)
      limiter.take(`address-${i}`, start)
    expect(limiter.size).toBe(100)
    limiter.take('late', start + 60_000)
    expect(limiter.size).toBe(1)
  })
})
