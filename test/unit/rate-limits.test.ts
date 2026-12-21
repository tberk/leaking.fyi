import type { H3Event } from 'h3'
import { describe, expect, it, vi } from 'vitest'
import { addressKey, createRateLimiter, runLiveChecks } from '../../server/utils/rate-limits'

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

it('bounds memory without evicting an active quota', () => {
  const limiter = createRateLimiter({ limit: 1, windowMs: 2000, maxKeys: 1 })
  expect(limiter.take('a', 0).allowed).toBe(true)
  expect(limiter.take('b', 500)).toEqual({ allowed: false, retryAfter: 2 })
  expect(limiter.take('a', 1000).allowed).toBe(false)
  expect(limiter.take('b', 2000).allowed).toBe(true)
  expect(limiter.size).toBe(1)
})

it('groups IPv6 addresses by network and rejects invalid client headers', () => {
  expect(addressKey('2001:0DB8:0:1::1')).toBe(addressKey('2001:db8:0:1:2:3:4:5'))
  expect(addressKey('2001:db8:0:2::1')).not.toBe(addressKey('2001:db8:0:1::1'))
  expect(addressKey('::1')).toBe(addressKey('::2'))
  expect(addressKey('192.0.2.1')).toBe('192.0.2.1')
  for (const invalid of ['', 'bad', '::1%lo', '192.0.2.1, 192.0.2.2'])
    expect(addressKey(invalid)).toBeNull()
})

it('bounds concurrent and total live checks across clients, releasing failed runs', async () => {
  let visitor = 0
  vi.stubGlobal('getRequestHeader', () => `192.0.2.${++visitor}`)
  vi.stubGlobal('setResponseHeader', vi.fn())
  vi.stubGlobal('createError', (error: unknown) => error)
  try {
    const event = {} as H3Event
    const held = Promise.withResolvers<undefined>()
    const one = runLiveChecks(event, () => held.promise)
    const two = runLiveChecks(event, async () => {
      throw new Error('offline')
    })
    const probe = vi.fn(async () => true)
    await expect(runLiveChecks(event, probe)).rejects.toMatchObject({ status: 429 })
    expect(probe).not.toHaveBeenCalled()
    await expect(two).rejects.toThrow('offline')
    await expect(runLiveChecks(event, probe)).resolves.toBe(true)
    held.resolve(undefined)
    await one
    for (let i = 3; i < 30; i++)
      await runLiveChecks(event, probe)
    await expect(runLiveChecks(event, probe)).rejects.toMatchObject({ status: 429 })
    expect(probe).toHaveBeenCalledTimes(28)
  }
  finally {
    vi.unstubAllGlobals()
  }
})
