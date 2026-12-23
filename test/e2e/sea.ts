import { expect } from 'vitest'
import type { CaptainResponse, VoyageResponse } from '../../shared/types/captains'
import type { MarketResponse, TradeResponse, TradeSide } from '../../shared/types/market'
import type { GoodId } from '../../shared/utils/goods'
import type { HostResponse } from '../utils'
import { fetchWithHost } from '../utils'

/**
 * Captains and voyages over HTTP, as a browser makes them, for the suites
 * that need a captain somewhere on the sea.
 */

export const hostOf = (port: string) => port === 'isle' ? 'farisle.tberk.com' : `${port}.leaking.fyi`
export const json = { 'content-type': 'application/json' }
export const html = { accept: 'text/html' }

export function setCookies(res: HostResponse): string[] {
  const header = res.headers['set-cookie']
  return header === undefined ? [] : Array.isArray(header) ? header : [header]
}

/** The `Cookie` header a browser would send back for the session cookie a response set. */
export function cookieOf(res: HostResponse): string {
  const [cookie] = setCookies(res)
  expect(cookie).toBeDefined()
  return cookie!.split(';')[0]!
}

let names = 0
const NAMES = ['Salty Gull', 'Wily Otter', 'Mossy Walrus', 'Steady Tern', 'Gusty Puffin', 'Keen Eel', 'Lucky Mast', 'Tidy Sprat']

/** Signs a new captain on at `host`, and returns the cookie of that host. */
export async function signOn(host = 'coral.leaking.fyi', headers: Record<string, string> = {}): Promise<string> {
  const res = await fetchWithHost('/api/captain', host, { ...json, 'cf-connecting-ip': `192.0.2.${names % 256}`, ...headers }, {
    method: 'POST',
    body: JSON.stringify({ name: NAMES[names++ % NAMES.length] }),
  })
  expect(res.status).toBe(201)
  return cookieOf(res)
}

// Seeded ports use their first hostname label as ID, except Isle on its own
// domain. A founded port must supply the durable ID from its page or market instead.
function pageHeaders(host: string, headers: Record<string, string>) {
  return { ...json, 'x-port-id': host === hostOf('isle') ? 'isle' : host.split('.')[0]!, ...headers }
}

export function requestTicket(host: string, cookie: string | null, to: string, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/voyage', host, { ...pageHeaders(host, headers), ...(cookie && { cookie }) }, {
    method: 'POST',
    body: JSON.stringify({ to }),
  })
}

/** Asks `host` for a ticket to `to`, and returns the ticket. */
export async function ticketFor(host: string, cookie: string, to: string): Promise<string> {
  const res = await requestTicket(host, cookie, to)
  expect(res.status).toBe(201)
  const { url } = JSON.parse(res.body) as VoyageResponse
  return new URL(url).searchParams.get('ticket')!
}

export function dock(host: string, ticket: string, headers: Record<string, string> = {}) {
  return fetchWithHost(`/dock?ticket=${encodeURIComponent(ticket)}`, host, headers)
}

/**
 * The refusal of a ticket that `/dock` turned away: it sends the browser on to
 * the page that says why, without the ticket, and sets no cookie.
 */
export function refusalOf(res: HostResponse): { reason: string | null, from: string | null, location: string } {
  expect(res.status).toBe(303)
  expect(setCookies(res)).toEqual([])
  const location = String(res.headers.location)
  const url = new URL(location, 'http://port.invalid')
  expect(url.pathname).toBe('/turned-away')
  expect(url.searchParams.has('ticket')).toBe(false)
  return { reason: url.searchParams.get('reason'), from: url.searchParams.get('from'), location }
}

export async function captainAt(host: string, cookie: string) {
  const res = await fetchWithHost('/api/captain', host, { cookie })
  return (JSON.parse(res.body) as CaptainResponse).captain
}

/** Sails a captain from `from` to `to`, and returns the cookie the destination set. */
export async function voyage(fromCookie: string, from: string, to: string): Promise<string> {
  const answer = await requestTicket(hostOf(from), fromCookie, to)
  expect(answer.status).toBe(201)
  const url = new URL((JSON.parse(answer.body) as VoyageResponse).url)
  const res = await fetchWithHost(url.pathname + url.search, url.hostname)
  expect(res.status).toBe(303)
  return cookieOf(res)
}

export async function marketAt(host: string, cookie: string | null) {
  const res = await fetchWithHost('/api/market', host, cookie ? { cookie } : {})
  return { res, body: JSON.parse(res.body) as MarketResponse & { data?: unknown } }
}

export async function openMarket(host: string, cookie: string): Promise<MarketResponse> {
  const { res, body } = await marketAt(host, cookie)
  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  return body
}

export function postTrade(host: string, cookie: string, body: unknown, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/market/trade', host, { ...pageHeaders(host, headers), cookie }, { method: 'POST', body: JSON.stringify(body) })
}

/** What the market quotes for trading `units` of `good`. */
export function quote(market: MarketResponse, good: GoodId, side: TradeSide, units: number): number {
  const entry = market.goods.find(item => item.good === good)!
  const total = (side === 'buy' ? entry.buyTotals : entry.sellTotals)[units - 1]
  expect(total, `${side} ${units} ${good}`).toBeDefined()
  return total!
}

/** Trades at the price the market quotes now, and returns the answer. */
export async function trade(host: string, cookie: string, good: GoodId, side: TradeSide, units: number): Promise<TradeResponse> {
  const market = await openMarket(host, cookie)
  const total = quote(market, good, side, units)
  const res = await postTrade(host, cookie, { good, side, units, total }, { 'x-port-id': market.port })
  expect(res.status).toBe(201)
  const result = JSON.parse(res.body) as TradeResponse
  expect(result.trade.total).toBe(total)
  return result
}
