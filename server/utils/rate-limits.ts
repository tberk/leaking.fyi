import { isIP } from 'node:net'
import type { H3Event } from 'h3'

/**
 * The sea runs in one process. Its quotas reset on restart.
 */

export interface RateLimiter {
  /**
   * Counts a request for `key`, when the limit allows it. Answers whether it
   * was allowed and, when it was not, how many seconds until one is.
   */
  take: (key: string, now?: number) => { allowed: true } | { allowed: false, retryAfter: number }
  /** How many keys are tracked, for tests. */
  readonly size: number
}

/**
 * A sliding-window limit of `limit` requests per key in `windowMs`. Each key
 * keeps the times of its requests within the window; keys whose window has
 * passed are swept out once per window, so a flood of keys does not grow the
 * map for longer than that.
 */
export function createRateLimiter(options: { limit: number, windowMs: number, maxKeys?: number }): RateLimiter {
  const { limit, windowMs, maxKeys = 10_000 } = options
  const hits = new Map<string, number[]>()
  let nextSweep = 0

  function sweep(now: number) {
    for (const [key, times] of hits) {
      if (times.at(-1)! <= now - windowMs)
        hits.delete(key)
    }
    nextSweep = now + windowMs
  }

  return {
    take(key, now = Date.now()) {
      if (now >= nextSweep)
        sweep(now)
      // Keep existing quotas even under pressure from many distinct clients.
      if (hits.size >= maxKeys && !hits.has(key))
        return { allowed: false, retryAfter: Math.max(1, Math.ceil((nextSweep - now) / 1000)) }
      const times = (hits.get(key) ?? []).filter(time => time > now - windowMs)
      if (times.length >= limit) {
        hits.set(key, times)
        return { allowed: false, retryAfter: Math.max(1, Math.ceil((times[0]! + windowMs - now) / 1000)) }
      }
      times.push(now)
      hits.set(key, times)
      return { allowed: true }
    },
    get size() {
      return hits.size
    },
  }
}

/** Sign-ons: 10 per client address an hour. */
export const SIGN_ON_LIMIT = { limit: 10, windowMs: 60 * 60 * 1000 }

/** Docking tickets: 30 per captain a minute, reissued tickets included. */
export const TICKET_LIMIT = { limit: 30, windowMs: 60 * 1000 }

/** Trades: 60 per captain a minute. */
export const TRADE_LIMIT = { limit: 60, windowMs: 60 * 1000 }

/** Founded ports: 3 per client address an hour. */
export const FOUNDING_LIMIT = { limit: 3, windowMs: 60 * 60 * 1000 }

/**
 * Changes on a harbour master's dashboard: 20 per port a minute.
 */
export const DASHBOARD_LIMIT = { limit: 20, windowMs: 60 * 1000 }

const signOns = createRateLimiter(SIGN_ON_LIMIT)
const tickets = createRateLimiter(TICKET_LIMIT)
const trades = createRateLimiter(TRADE_LIMIT)
const foundings = createRateLimiter(FOUNDING_LIMIT)
const dashboardChanges = createRateLimiter(DASHBOARD_LIMIT)

const liveChecks = createRateLimiter({ limit: 6, windowMs: 60_000 })
const allLiveChecks = createRateLimiter({ limit: 30, windowMs: 60_000 })
let activeChecks = 0

/** Use one quota per IPv4 address or IPv6 /64, including alternate spellings. */
export function addressKey(address: string): string | null {
  if (address.includes('%'))
    return null
  switch (isIP(address)) {
    case 4: return address
    case 6: {
      // The URL parser expands embedded IPv4 and normalizes compressed zeros.
      const canonical = new URL(`http://[${address}]`).hostname.slice(1, -1)
      const [left, right] = canonical.split('::')
      const head = left ? left.split(':') : []
      const tail = right ? right.split(':') : []
      const parts = [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail]
      return parts.slice(0, 4).join(':')
    }
    default: return null
  }
}

/** Production ingress admits only Cloudflare. Missing or invalid IPs share one quota. */
function clientAddress(event: H3Event): string {
  return addressKey(getRequestHeader(event, 'cf-connecting-ip')?.trim() ?? '') ?? 'unknown'
}

function refuse(event: H3Event, retryAfter: number, statusText: string): never {
  setResponseHeader(event, 'retry-after', retryAfter)
  throw createError({ status: 429, statusText })
}

/** Only the in-process probe can sign on without spending a visitor's quota. */
export function limitSignOns(event: H3Event): void {
  if (probeSignOn.getStore() || useAppConfig().seaRoot === 'localhost')
    return
  const result = signOns.take(clientAddress(event))
  if (!result.allowed)
    refuse(event, result.retryAfter, 'Too many sign-ons from this address')
}

/** Counts a docking ticket against the captain, or answers 429. */
export function limitTickets(event: H3Event, captain: string): void {
  const result = tickets.take(captain)
  if (!result.allowed)
    refuse(event, result.retryAfter, 'Too many docking tickets')
}

/** Counts a trade against the captain, or answers 429. */
export function limitTrades(event: H3Event, captain: string): void {
  const result = trades.take(captain)
  if (!result.allowed)
    refuse(event, result.retryAfter, 'Too many trades')
}

/**
 * Counts a founding against the visitor's address, and answers whether the
 * limit allows it; when it does not, the answer says when to try again. The
 * harbour office calls it once the founding is sure to go ahead, so a
 * founding refused for another reason is not counted.
 */
export function takeFounding(event: H3Event): boolean {
  if (useAppConfig().seaRoot === 'localhost')
    return true
  const result = foundings.take(clientAddress(event))
  if (!result.allowed)
    setResponseHeader(event, 'retry-after', result.retryAfter)
  return result.allowed
}

/** Counts a change on the dashboard of `port`, or answers 429. */
export function limitDashboardChanges(event: H3Event, port: string): void {
  const result = dashboardChanges.take(port)
  if (!result.allowed)
    refuse(event, result.retryAfter, 'Too many changes to this port')
}

/** Bound public fan-out across all ports. Stored reads and scheduled jobs stay independent. */
export async function runLiveChecks<T>(event: H3Event, run: () => Promise<T>): Promise<T> {
  const personal = liveChecks.take(clientAddress(event))
  if (!personal.allowed)
    refuse(event, personal.retryAfter, 'Too many live checks')
  if (activeChecks >= 2)
    refuse(event, 5, 'Live checks are busy')
  const shared = allLiveChecks.take('sea')
  if (!shared.allowed)
    refuse(event, shared.retryAfter, 'Too many live checks')

  activeChecks++
  try {
    return await run()
  }
  finally {
    activeChecks--
  }
}
