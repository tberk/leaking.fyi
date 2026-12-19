import { expect } from 'vitest'
import type { CaptainResponse, VoyageResponse } from '../../shared/types/captains'
import type { MarketResponse, TradeResponse, TradeSide } from '../../shared/types/market'
import type { GoodId } from '../../shared/utils/goods'
import { portPlace, SEA_ROOT_DOMAIN } from '../../shared/utils/hosts'
import type { HostResponse } from '../utils'
import { fetchWithHost } from '../utils'

/**
 * Captains and voyages over HTTP, as a browser makes them, for the suites
 * that need a captain somewhere on the sea.
 */

/**
 * The place of a port under `leaking.fyi`, as the app names it: the far
 * island's own domain, and the bay's host with its prefix, which
 * `fetchWithHost` requests paths below.
 */
export const hostOf = (port: string) => portPlace(port, SEA_ROOT_DOMAIN)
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
export async function signOn(host = 'saltwick.leaking.fyi', headers: Record<string, string> = {}): Promise<string> {
  const res = await fetchWithHost('/api/captain', host, { ...json, ...headers }, {
    method: 'POST',
    body: JSON.stringify({ name: NAMES[names++ % NAMES.length] }),
  })
  expect(res.status).toBe(201)
  return cookieOf(res)
}

export function requestTicket(host: string, cookie: string | null, to: string, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/voyage', host, { ...json, ...(cookie && { cookie }), ...headers }, {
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

/** Trades at the total the market of `host` quotes now, and returns the answer. */
export async function trade(host: string, cookie: string, good: GoodId, side: TradeSide, units: number): Promise<TradeResponse> {
  const market = JSON.parse((await fetchWithHost('/api/market', host, { cookie })).body) as MarketResponse
  const entry = market.goods.find(item => item.good === good)!
  const total = (side === 'buy' ? entry.buyTotals : entry.sellTotals)[units - 1]
  const res = await fetchWithHost('/api/market/trade', host, { ...json, cookie }, {
    method: 'POST',
    body: JSON.stringify({ good, side, units, total }),
  })
  expect(res.status).toBe(201)
  return JSON.parse(res.body) as TradeResponse
}
