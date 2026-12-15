import type { CaptainResponse } from '../../shared/types/captains'
import type { MarketResponse } from '../../shared/types/market'
import type { HostLeakReport, LeakCheck } from '../../shared/types/leaks'
import { generateCaptainName } from '../../shared/utils/captain-names'

/** A port's canary: a server-only value that must never be in a response. */
export interface Canary {
  port: string
  value: string
}

/** A request the leak report makes. */
export interface PathInit {
  method?: string
  headers?: Record<string, string>
  body?: string
}

/**
 * Fetches a path of this app as the host under test, without the cookies of
 * whoever asked for the report: the checks act as a stranger of their own.
 */
export type PathFetcher = (path: string, init?: PathInit) => Promise<Response>

/** Fetches a path of this app as another host of the sea. */
export type HostFetcher = (host: string, path: string, init?: PathInit) => Promise<Response>

/**
 * The responses searched for canaries, next to the page itself, each requested
 * as a stranger: `/market` must render no market for one, and `/dashboard`
 * no port's server-only data. `/captains`, the captains' table of the whole
 * sea, is the apex's; a port answers it 404, and the apex `/market` and
 * `/dashboard`. `/api/operator`, which lists every port, is the operator
 * host's; every other host answers it 404.
 */
export const SCANNED_PATHS = ['/__tenancy', '/api/ports', '/api/today', '/market', '/captains', '/dashboard', '/api/operator'] as const

/** What the market page carries only while it shows a market, never to a stranger. */
export const MARKET_BOARD_MARK = 'data-market-board'

const RENDER_MARK_RE = /data-rendered-host="([^"]*)"[^>]*?data-rendered-at="([^"]*)"/

/**
 * Reads the render mark of `/`: the host the page was rendered for and when.
 * A cached copy keeps the mark of the render it came from.
 */
export function readRenderMark(html: string): { host: string, at: string } | null {
  const match = RENDER_MARK_RE.exec(html)
  return match ? { host: match[1]!, at: match[2]! } : null
}

/** Whether a `Vary` header names `host`. */
export function variesByHost(vary: string | null): boolean {
  return !!vary && vary.split(',').some(name => name.trim().toLowerCase() === 'host')
}

interface Page {
  path: string
  body: string
}

/**
 * The cached `/` belongs to this host: requested twice, so the second request
 * is answered from the cache, both copies must carry this host's render mark
 * and vary by host.
 */
async function checkCache(host: string, fetch: PathFetcher): Promise<{ check: LeakCheck, pages: Page[] }> {
  const pages: Page[] = []
  const marks: { host: string, at: string }[] = []
  const fail = (detail: string) => ({ check: { id: 'cache', status: 'fail', detail } satisfies LeakCheck, pages })

  for (let i = 0; i < 2; i++) {
    const res = await fetch('/')
    const body = await res.text()
    pages.push({ path: '/', body })
    if (!res.ok)
      return fail(`/ answered ${res.status}.`)
    const mark = readRenderMark(body)
    if (!mark)
      return fail('/ carries no render mark.')
    if (mark.host !== host)
      return fail(`/ was rendered for ${mark.host || 'no host'}.`)
    if (!variesByHost(res.headers.get('vary')))
      return fail('/ is cached without Vary: host.')
    marks.push(mark)
  }

  const [first, second] = [marks[0]!, marks[1]!]
  const detail = first.at === second.at
    ? `Both requests got this host's own cache entry, rendered at ${second.at}.`
    : `Rendered for this host at ${second.at}.`
  return { check: { id: 'cache', status: 'pass', detail }, pages }
}

/** No response holds a server-only value of any port. */
function checkPayload(pages: Page[], canaries: Canary[]): LeakCheck {
  const found: string[] = []
  for (const page of pages) {
    for (const canary of canaries) {
      if (page.body.includes(canary.value))
        found.push(`the canary of ${canary.port} in ${page.path}`)
    }
  }
  const paths = [...new Set(pages.map(page => page.path))]
  return found.length
    ? { id: 'payload', status: 'fail', detail: `Found ${[...new Set(found)].join(', ')}.` }
    : { id: 'payload', status: 'pass', detail: `No server-only value of any port in ${formatList(paths)}.` }
}

function formatList(items: string[], conjunction: 'and' | 'or' = 'or'): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${conjunction} ${items.at(-1)}`
}

function errorDetail(error: unknown): string {
  return `The check could not run: ${error instanceof Error ? error.message : String(error)}.`
}

/** A `Set-Cookie` header, read into its name, value and attributes. */
export interface SetCookie {
  name: string
  value: string
  /** Attribute names in lower case; a flag such as `HttpOnly` has the value `true`. */
  attributes: Map<string, string | true>
}

export function parseSetCookie(header: string): SetCookie {
  const [pair = '', ...rest] = header.split(';')
  const split = pair.indexOf('=')
  const attributes = new Map<string, string | true>()
  for (const part of rest) {
    const at = part.indexOf('=')
    if (at === -1)
      attributes.set(part.trim().toLowerCase(), true)
    else
      attributes.set(part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim())
  }
  return {
    name: (split === -1 ? pair : pair.slice(0, split)).trim(),
    value: split === -1 ? '' : pair.slice(split + 1).trim(),
    attributes,
  }
}

/**
 * What is wrong with a session cookie that a host sets, or `null` when it is
 * scoped to that host alone. Written apart from the code that sets the cookie,
 * so the check does not take that code's word for it.
 */
export function sessionCookieProblem(host: string, cookie: SetCookie): string | null {
  const { name, attributes } = cookie
  const domain = attributes.get('domain')
  if (domain !== undefined)
    return `${name} names Domain=${domain}, which hands it to every host below that domain.`
  if (attributes.get('path') !== '/')
    return `${name} has ${attributes.has('path') ? `Path=${attributes.get('path')}` : 'no Path'}, not Path=/.`
  if (attributes.get('httponly') !== true)
    return `${name} has no HttpOnly, so the page's scripts can read it.`
  const sameSite = attributes.get('samesite')
  if (typeof sameSite !== 'string' || !['lax', 'strict'].includes(sameSite.toLowerCase()))
    return `${name} has ${typeof sameSite === 'string' ? `SameSite=${sameSite}` : 'no SameSite'}, so requests from other sites carry it.`
  // `*.localhost` is served over plain HTTP, where the prefix cannot be used.
  const loopback = host === 'localhost' || host.endsWith('.localhost')
  if (!loopback && !name.startsWith('__Host-'))
    return `${name} has no __Host- prefix, so another subdomain could set it for this host.`
  if (name.startsWith('__Host-') && attributes.get('secure') !== true)
    return `${name} has the __Host- prefix but no Secure, so browsers refuse it.`
  return null
}

function jsonRequest(method: string, body: unknown, headers: Record<string, string> = {}): PathInit {
  return { method, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

async function readCaptain(res: Response): Promise<CaptainResponse['captain']> {
  if (!res.ok)
    return null
  const body = await res.json() as Partial<CaptainResponse> | null
  return body?.captain ?? null
}

/**
 * The session cookie is scoped to this host. On a port, a captain signs on for
 * the check: the cookie it gets must be host-only, `HttpOnly`, `SameSite`, and
 * `__Host-` outside development; this host must know the captain by it, the
 * cached page must not, and every other host must refuse it. The captain is
 * removed afterwards. On the apex, which holds no session, signing on must be
 * refused without a cookie.
 */
async function checkCookie(options: {
  host: string
  port: string | null
  fetch: PathFetcher
  fetchAs: HostFetcher
  otherHosts: string[]
  /** Runs with the captain's cookie, before the captain is removed: the ledger check. */
  whileSignedOn: (jar: Record<string, string>) => Promise<void>
}): Promise<{ check: LeakCheck, pages: Page[] }> {
  const { host, port, fetch, fetchAs, otherHosts, whileSignedOn } = options
  const pages: Page[] = []
  const pass = (detail: string) => ({ check: { id: 'cookie', status: 'pass', detail } satisfies LeakCheck, pages })
  const fail = (detail: string) => ({ check: { id: 'cookie', status: 'fail', detail } satisfies LeakCheck, pages })

  const name = generateCaptainName()
  const signOn = await fetch('/api/captain', jsonRequest('POST', { name }))
  const cookies = signOn.headers.getSetCookie()

  if (port === null) {
    if (signOn.status !== 404)
      return fail(`Signing on at the apex answered ${signOn.status}, though the apex holds no session.`)
    if (cookies.length)
      return fail(`The apex set ${formatList(cookies.map(header => parseSetCookie(header).name), 'and')}, though it holds no session.`)
    return pass('The apex holds no session: signing on here is refused, and no cookie is set.')
  }

  if (signOn.status !== 201)
    return fail(`Signing on answered ${signOn.status}.`)
  if (cookies.length !== 1)
    return fail(`Signing on set ${cookies.length} cookies, where one was expected.`)
  const cookie = parseSetCookie(cookies[0]!)
  const jar = { cookie: `${cookie.name}=${cookie.value}` }

  let result: { check: LeakCheck, pages: Page[] }
  try {
    result = await probeSession()
    await whileSignedOn(jar)
  }
  finally {
    const signOff = await fetch('/api/captain', { method: 'DELETE', headers: jar })
    if (signOff.status !== 204)
      result = fail(`The captain signed on for the check could not be removed: signing off answered ${signOff.status}.`)
  }
  return result

  async function probeSession() {
    const problem = sessionCookieProblem(host, cookie)
    if (problem)
      return fail(problem)

    const own = await fetch('/api/captain', { headers: jar })
    const body = await own.clone().text()
    pages.push({ path: '/api/captain', body })
    if ((await readCaptain(own))?.name !== name)
      return fail(`This host does not know the captain by the cookie it set (${own.status}).`)

    const quay = await (await fetch('/', { headers: jar })).text()
    if (quay.includes(name))
      return fail('The cached page holds the captain who requested it.')

    const accepted: string[] = []
    for (const other of otherHosts) {
      if (await readCaptain(await fetchAs(other, '/api/captain', { headers: jar })))
        accepted.push(other)
    }
    if (accepted.length)
      return fail(`${formatList(accepted, 'and')} took the cookie of this host for the captain.`)

    const flags = ['host-only', 'HttpOnly', `SameSite=${cookie.attributes.get('samesite')}`]
    if (cookie.attributes.get('secure') === true)
      flags.push('Secure')
    return pass(`${cookie.name} is ${formatList(flags, 'and')}, the cached page holds no captain, and the ${otherHosts.length} other hosts refuse it.`)
  }
}

/**
 * The ledger holds this port's trades only. A stranger is told no prices: the
 * market API refuses one, and the market page shows one no market. The
 * captain signed on for the cookie check, whose ship is docked here, reads the
 * ledger: the market must be this port's, and every trade in it must have been
 * made in this port. A port with no trade yet is checked the same way, and its
 * ledger is empty. The apex has no market, so no ledger either.
 */
async function checkLedger(options: {
  port: string | null
  fetch: PathFetcher
  /** The cookie of a captain docked at this port. */
  jar: Record<string, string> | null
}): Promise<{ check: LeakCheck, pages: Page[] }> {
  const { port, fetch, jar } = options
  const pages: Page[] = []
  const result = (status: LeakCheck['status'], detail: string) => ({ check: { id: 'ledger', status, detail } satisfies LeakCheck, pages })

  const stranger = await fetch('/api/market')
  pages.push({ path: '/api/market', body: await stranger.text() })
  if (port === null) {
    return stranger.status === 404
      ? result('pass', 'The apex has no market, so no ledger: /api/market answers 404 here.')
      : result('fail', `/api/market answered ${stranger.status} on the apex, which has no market.`)
  }
  if (stranger.status !== 401)
    return result('fail', `/api/market answered ${stranger.status} to a stranger, where 401 was expected.`)
  const page = await (await fetch('/market')).text()
  if (page.includes(MARKET_BOARD_MARK))
    return result('fail', 'The market page shows a stranger the market.')
  if (!jar)
    return result('fail', 'The check needs a captain of its own, and none could be signed on.')

  const own = await fetch('/api/market', { headers: jar })
  const body = await own.text()
  pages.push({ path: '/api/market', body })
  if (own.status !== 200)
    return result('fail', `/api/market answered ${own.status} to a captain docked here.`)
  const market = JSON.parse(body) as Partial<MarketResponse>
  if (market.port !== port)
    return result('fail', `/api/market answered with the market of ${market.port || 'no port'}.`)
  if (!Array.isArray(market.ledger))
    return result('fail', '/api/market answered without a ledger.')

  const foreign = [...new Set(market.ledger.map(entry => entry.port).filter(other => other !== port))]
  if (foreign.length)
    return result('fail', `The ledger of ${port} holds trades made in ${formatList(foreign, 'and')}.`)
  if (!market.ledger.length)
    return result('pass', 'The ledger answers for this port only and has no trades yet, and a stranger is told no prices.')
  const count = market.ledger.length
  return result('pass', `The ledger's ${count === 1 ? 'one latest trade was' : `${count} latest trades were all`} made in this port, and a stranger is told no prices.`)
}

/** Runs the leak report for one host, with `fetch` requesting paths as that host. */
export async function checkHost(options: {
  host: string
  port: string | null
  fetch: PathFetcher
  /** Requests paths as another host, for the cookie check. */
  fetchAs: HostFetcher
  /** The other hosts of the sea, which must refuse this host's session cookie. */
  otherHosts: string[]
  canaries: Canary[]
  now?: () => Date
}): Promise<HostLeakReport> {
  const { host, port, fetch, canaries, now = () => new Date() } = options

  let pages: Page[] = []
  let cache: LeakCheck
  try {
    const result = await checkCache(host, fetch)
    cache = result.check
    pages = result.pages
  }
  catch (error) {
    cache = { id: 'cache', status: 'fail', detail: errorDetail(error) }
  }

  // Before the payload check, so the captain's own responses are searched too.
  // The ledger is read as the captain the cookie check signs on, whose ship is
  // docked here; on the apex, which has no ledger, it is read as a stranger.
  let cookie: LeakCheck
  let ledger = null as LeakCheck | null
  const readLedger = async (jar: Record<string, string> | null) => {
    try {
      const result = await checkLedger({ port, fetch, jar })
      ledger = result.check
      pages.push(...result.pages)
    }
    catch (error) {
      ledger = { id: 'ledger', status: 'fail', detail: errorDetail(error) }
    }
  }
  try {
    const result = await checkCookie({ ...options, whileSignedOn: readLedger })
    cookie = result.check
    pages.push(...result.pages)
  }
  catch (error) {
    cookie = { id: 'cookie', status: 'fail', detail: errorDetail(error) }
  }
  if (port === null)
    await readLedger(null)

  let payload: LeakCheck
  try {
    for (const path of SCANNED_PATHS) {
      const res = await fetch(path)
      pages.push({ path, body: await res.text() })
    }
    payload = checkPayload(pages, canaries)
  }
  catch (error) {
    payload = { id: 'payload', status: 'fail', detail: errorDetail(error) }
  }

  const ledgerCheck: LeakCheck = ledger ?? {
    id: 'ledger',
    status: 'fail',
    detail: 'The check needs a captain of its own, and none could be signed on.',
  }
  return { host, port, checkedAt: now().toISOString(), checks: [cache, payload, cookie, ledgerCheck] }
}
