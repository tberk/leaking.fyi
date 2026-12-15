import type { H3Event } from 'h3'

/**
 * Rate limits, kept in memory: the sea runs as one instance, and a restart
 * that forgets them costs nothing, as there are no prizes to protect.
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
export function createRateLimiter(options: { limit: number, windowMs: number }): RateLimiter {
  const { limit, windowMs } = options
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
 * Changes on a harbour master's dashboard: 20 per port a minute. Each one
 * drops the cached chart and quays, which are rendered again.
 */
export const DASHBOARD_LIMIT = { limit: 20, windowMs: 60 * 1000 }

const signOns = createRateLimiter(SIGN_ON_LIMIT)
const tickets = createRateLimiter(TICKET_LIMIT)
const trades = createRateLimiter(TRADE_LIMIT)
const foundings = createRateLimiter(FOUNDING_LIMIT)
const dashboardChanges = createRateLimiter(DASHBOARD_LIMIT)

/**
 * The visitor's address, as Cloudflare names it in `CF-Connecting-IP`, or
 * `null` for a request that did not come through Cloudflare: one the server
 * makes to itself, such as the leak report's, or one made to the origin
 * directly. The origin can be reached without Cloudflare, where the header can
 * be forged as easily as left out; that is accepted, as there are no prizes.
 */
export function clientAddress(event: H3Event): string | null {
  return getRequestHeader(event, 'cf-connecting-ip')?.trim() || null
}

function refuse(event: H3Event, retryAfter: number, statusText: string): never {
  setResponseHeader(event, 'retry-after', retryAfter)
  throw createError({ status: 429, statusText })
}

/**
 * Counts a sign-on against the visitor's address, or answers 429. Requests
 * without an address are not counted: the leak report signs a captain on and
 * off on every run, in-process.
 */
export function limitSignOns(event: H3Event): void {
  const address = clientAddress(event)
  if (address === null)
    return
  const result = signOns.take(address)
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
 * founding refused for another reason is not counted. Requests without an
 * address are not counted, as for sign-ons.
 */
export function takeFounding(event: H3Event): boolean {
  const address = clientAddress(event)
  if (address === null)
    return true
  const result = foundings.take(address)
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
