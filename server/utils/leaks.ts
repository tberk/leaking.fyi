import { setTimeout } from 'node:timers/promises'
import { parse } from 'devalue'
import type { TideObservation } from '../../shared/utils/tides'
import { TIDE_SWR_SECONDS } from '../../shared/utils/tides'
import type { CaptainResponse } from '../../shared/types/captains'
import type { MarketResponse } from '../../shared/types/market'
import type { HostLeakReport, LeakCheck } from '../../shared/types/leaks'
import { generateCaptainName } from '../../shared/utils/captain-names'
import { FARISLE_DOMAIN, isLoopbackHost } from '../../shared/utils/hosts'
import type { SitemapSide } from '../../shared/utils/site'
import { inSitemapOf } from '../../shared/utils/site'

/** A port's canary: a server-only value that must never be in a response. */
export interface Canary {
  port: string
  value: string
}

/**
 * The scheme an in-process request names for `host`: the one its visitors
 * use, `https` in production and `http` in development and on a local host.
 * Cached routes keep an entry per scheme (`trustForwardedProto`), so the leak
 * report must ask for the entries that visitors are handed.
 */
export function visitorProtocol(host: string, production: boolean = !import.meta.dev): 'http' | 'https' {
  return production && !isLoopbackHost(host) ? 'https' : 'http'
}

// SEO probes use default ports. Only the live Tide Report probe includes
// the browser's local port to compare its cache entry.
function siteOrigin(host: string) {
  return `${visitorProtocol(host)}://${host}`
}

export interface LeakSite {
  host: string
  side: SitemapSide
  compareHost: string
  rootDomain: string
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

interface Page {
  path: string
  body: string
}

const CANONICAL_RE = /<link rel="canonical" href="([^"]*)"/
const ABSOLUTE_HREF_RE = /href="(https?:\/\/[^"]*)"/g

/** Reads the canonical URL of a page, or `null` when it names none. */
export function readCanonical(html: string): string | null {
  return CANONICAL_RE.exec(html)?.[1] ?? null
}

/** Whether `hostname` is a host of the sea: the root domain, a host below it, or a port's own domain. */
function isSeaHostname(hostname: string, rootDomain: string): boolean {
  return hostname === rootDomain || hostname.endsWith(`.${rootDomain}`) || hostname === FARISLE_DOMAIN
}

/**
 * The first link of a page to a host of the sea with another scheme than the
 * page's canonical URL, or `null`. Links are built per request, so a page
 * rendered by a request with another scheme, such as the leak report's own
 * in-process ones, and then cached, would send every visitor there.
 */
export function readForeignSchemeLink(html: string, rootDomain: string): string | null {
  const canonical = URL.parse(readCanonical(html) ?? '')
  if (!canonical)
    return null
  for (const [, href] of html.matchAll(ABSOLUTE_HREF_RE)) {
    const url = URL.parse(decodeXml(href!))
    if (!url || url.protocol === canonical.protocol || !isSeaHostname(url.hostname, rootDomain))
      continue
    return href!
  }
  return null
}

export const TIDE_PATHS = ['/tides', '/tides/_payload.json'] as const
const TIDE_MARK = /data-tide-port="([^"]+)" data-tide-host="([^"]+)" data-tide-at="([^"]+)" data-tide-id="([^"]+)"/

/** HTML and Nuxt's extracted data render independently. Read each one's own stamp. */
export function readTideMark(path: string, body: string): TideObservation | null {
  if (path === '/tides') {
    const match = TIDE_MARK.exec(body)
    return match ? { port: match[1]!, host: match[2]!, at: match[3]!, id: match[4]! } : null
  }
  try {
    return parse(body, { ShallowReactive: value => value }).data.tide ?? null
  }
  catch {
    return null
  }
}

interface CacheProbe {
  host: string
  port: string | null
  tideHost: string
  rootDomain: string
  fetch: PathFetcher
  now: () => Date
}

async function checkTides(path: string, probe: CacheProbe, pages: Page[]) {
  const { tideHost: host, port, rootDomain, fetch, now } = probe
  let stale: string | undefined
  let fresh: TideObservation | undefined
  // The first request after expiry can start a background fill. Bound retries
  // and validate even stale replies before letting the next one replace them.
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await fetch(path)
    const body = await res.text()
    pages.push({ path, body })
    if (!res.ok)
      throw new Error(`${path} answered ${res.status}`)
    const mark = readTideMark(path, body)
    const age = now().getTime() - Date.parse(mark?.at ?? '')
    if (!mark?.id || !Number.isFinite(age) || age < 0)
      throw new Error(`${path} carries no valid render mark`)
    if (mark.port !== port || mark.host !== host)
      throw new Error(`${path} belongs to ${mark.port} on ${mark.host}, expected ${port} on ${host}`)
    const policy = res.headers.get('cache-control')?.split(',').map(directive => directive.trim())
    if (!policy?.includes(`s-maxage=${TIDE_SWR_SECONDS}`) || !policy.includes('stale-while-revalidate') || res.headers.has('set-cookie'))
      throw new Error(`${path} lacks the public ${TIDE_SWR_SECONDS}s SWR policy or sets a cookie`)
    if (path === '/tides' && readForeignSchemeLink(body, rootDomain))
      throw new Error('/tides links to the sea with a different scheme')

    if (age >= TIDE_SWR_SECONDS * 1000) {
      stale = mark.id
      fresh = undefined
      await setTimeout(40)
      continue
    }
    if (mark.id === stale)
      throw new Error(`${path} reused an expired render ID`)
    if (fresh) {
      if (fresh.id === mark.id && fresh.at === mark.at)
        return { stale, id: mark.id }
      if (now().getTime() - Date.parse(fresh.at) < TIDE_SWR_SECONDS * 1000)
        throw new Error(`${path} changed within the fresh window`)
      stale = fresh.id
    }
    fresh = mark
  }
  throw new Error(`${path} did not settle on a fresh render after expiry`)
}

/** The chart, quays and operator page must always be fresh and belong to this host. */
async function checkCache(probe: CacheProbe): Promise<{ check: LeakCheck, pages: Page[] }> {
  const { host, port, tideHost, rootDomain, fetch } = probe
  const pages: Page[] = []
  let renderedAt = ''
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
    if (!res.headers.get('cache-control')?.includes('no-store'))
      return fail('/ may be cached.')
    const foreign = readForeignSchemeLink(body, rootDomain)
    if (foreign)
      return fail(`/ links to ${foreign}, with another scheme than its canonical URL.`)
    renderedAt = mark.at
  }

  if (port) {
    const hits = []
    let tideRenderId: string | undefined
    try {
      for (const path of TIDE_PATHS) {
        const { stale, id } = await checkTides(path, probe, pages)
        if (path === '/tides')
          tideRenderId = id
        hits.push(`${path === '/tides' ? 'Page' : 'Payload'} ${stale ? `revalidated ${stale}, then ` : ''}hit ${id}.`)
      }
    }
    catch (error) {
      return fail(errorDetail(error))
    }
    const detail = `Tide Report for ${port} on ${tideHost} (${TIDE_SWR_SECONDS}s SWR). ${hits.join(' ')}`
    return { check: { id: 'cache', status: 'pass', detail, tideRenderId }, pages }
  }
  const detail = `Rendered for this host at ${renderedAt}.`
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
  const path = '/'
  const domain = attributes.get('domain')
  if (domain !== undefined)
    return `${name} names Domain=${domain}, which hands it to every host below that domain.`
  if (attributes.get('path') !== path)
    return `${name} has ${attributes.has('path') ? `Path=${attributes.get('path')}` : 'no Path'}, not Path=${path}.`
  if (attributes.get('httponly') !== true)
    return `${name} has no HttpOnly, so the page's scripts can read it.`
  const sameSite = attributes.get('samesite')
  if (typeof sameSite !== 'string' || !['lax', 'strict'].includes(sameSite.toLowerCase()))
    return `${name} has ${typeof sameSite === 'string' ? `SameSite=${sameSite}` : 'no SameSite'}, so requests from other sites carry it.`
  // `*.localhost` is served over plain HTTP, where the prefix cannot be used.
  const loopback = isLoopbackHost(host)
  if (!loopback && !name.startsWith('__Host-'))
    return `${name} has no __Host- prefix, so another subdomain could set it for this host.`
  if (/^__(?:Host|Secure)-/.test(name) && attributes.get('secure') !== true)
    return `${name} has the ${name.startsWith('__Host-') ? '__Host-' : '__Secure-'} prefix but no Secure, so browsers refuse it.`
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
 * page must not, and every other host must refuse it. The captain is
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
      return fail('The page holds the captain who requested it.')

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
    return pass(`${cookie.name} is ${formatList(flags, 'and')}, the page holds no captain, and the ${otherHosts.length} other hosts refuse it.`)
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

/** The URL of each page a sitemap lists. */
export function readSitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map(match => decodeXml(match[1]!))
}

/** When `@nuxtjs/sitemap` generated a sitemap, from the comment it ends it with. */
export function readSitemapGeneratedAt(xml: string): string | null {
  return /<!--[^>]*generated by[^>]*? at (\S+) -->/.exec(xml)?.[1] ?? null
}

/** The sitemaps a `robots.txt` names. */
export function readRobotsSitemaps(text: string): string[] {
  return [...text.matchAll(/^\s*sitemap:\s*(\S+)\s*$/gim)].map(match => match[1]!)
}

/** The `og:image` a page names, or `null`. */
export function readOgImage(html: string): string | null {
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/g)) {
    if (/\sproperty="og:image"/.test(tag))
      return decodeXml(/\scontent="([^"]*)"/.exec(tag)?.[1] ?? '') || null
  }
  return null
}

const XML_ENTITIES: Record<string, string> = { 'amp': '&', 'lt': '<', 'gt': '>', 'quot': '"', 'apos': '\'', '#39': '\'' }

/** Decodes the entities an XML or HTML attribute or text may hold a URL with. */
function decodeXml(value: string): string {
  return value.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, name: string) => XML_ENTITIES[name]!)
}

async function checkSitemap(options: { siteHost: string, previewHost?: string, side: SitemapSide, fetch: PathFetcher }): Promise<{ check: LeakCheck, pages: Page[] }> {
  const { siteHost, previewHost, side, fetch } = options
  const pages: Page[] = []
  const fail = (detail: string) => ({ check: { id: 'sitemap', status: 'fail', detail } satisfies LeakCheck, pages })

  let generated: string | null = null
  let count = 0
  // In dev, Sitemap previews the requested alias unless asked for canonical links.
  // Check both outputs on www and keep the repeated canonical read.
  const canonical = previewHost ? '/sitemap.xml?canonical' : '/sitemap.xml'
  const requests: [string, string][] = [[canonical, siteHost], [canonical, siteHost]]
  if (previewHost)
    requests.unshift(['/sitemap.xml', previewHost])
  for (const [path, expected] of requests) {
    const res = await fetch(path)
    const body = await res.text()
    pages.push({ path, body })
    if (!res.ok)
      return fail(`${path} answered ${res.status}.`)
    if (!res.headers.get('cache-control')?.includes('no-store'))
      return fail(`${path} may be cached.`)
    const locs = readSitemapLocs(body)
    if (!locs.length)
      return fail(`${path} lists no page.`)
    const foreign = locs.filter(loc => URL.parse(loc)?.origin !== siteOrigin(expected))
    if (foreign.length)
      return fail(`${path} lists ${formatList(foreign.slice(0, 3), 'and')}, not of ${expected}.`)
    const scoped = locs.map(loc => new URL(loc).pathname).filter(path => !inSitemapOf(side, path))
    if (scoped.length)
      return fail(`${path} lists ${formatList(scoped, 'and')}, which this host does not serve.`)
    generated = readSitemapGeneratedAt(body)
    count = locs.length
  }

  const robots = await fetch('/robots.txt')
  const text = await robots.text()
  pages.push({ path: '/robots.txt', body: text })
  if (!robots.ok)
    return fail(`/robots.txt answered ${robots.status}.`)
  const named = readRobotsSitemaps(text)
  const foreign = named.filter(url => url !== `${siteOrigin(siteHost)}/sitemap.xml`)
  if (foreign.length)
    return fail(`/robots.txt names ${formatList(foreign, 'and')}, not of ${siteHost}.`)
  const pagesOf = `${count === 1 ? 'one page' : `${count} pages`} of ${siteHost}`
  const listed = `The sitemap lists ${pagesOf}${generated ? `, generated at ${generated}` : ''}`
  const robotsSays = named.length ? `robots.txt names it` : 'robots.txt names no sitemap'
  return { check: { id: 'sitemap', status: 'pass', detail: `${listed}, and ${robotsSays}.` }, pages }
}

/**
 * The cached social image belongs to this host. `/` names an image of this
 * host's site, which is requested twice, so the second request is answered
 * from the image cache: both must be the same image. The image is drawn from
 * the site config of the host it is requested on, so the same URL requested
 * on `compareHost` must give another image; a cache that kept one entry for
 * both hosts would hand it this host's.
 */
async function checkImage(options: { siteHost: string, previewHost?: string, compareHost: string, fetch: PathFetcher, fetchAs: HostFetcher }): Promise<LeakCheck> {
  const { siteHost, compareHost, fetch, fetchAs } = options
  const fail = (detail: string): LeakCheck => ({ id: 'image', status: 'fail', detail })

  const page = await fetch('/')
  const body = await page.text()
  const url = readOgImage(body)
  if (!url)
    return fail('/ names no social image.')
  const imageHost = options.previewHost ?? siteHost
  const imageUrl = URL.parse(url)
  if (imageUrl?.origin !== siteOrigin(imageHost))
    return fail(`/ names the social image ${url}, not of ${imageHost}.`)
  if (readCanonical(body) !== `${siteOrigin(siteHost)}/`)
    return fail(`/ lacks a canonical URL on ${siteHost}.`)
  const path = imageUrl.pathname + imageUrl.search

  const read = async (host: string) => {
    const res = await fetchAs(host, path)
    const type = res.headers.get('content-type') ?? ''
    const bytes = Buffer.from(await res.arrayBuffer())
    const problem = !res.ok ? `answered ${res.status}` : !type.startsWith('image/') ? `answered with ${type || 'no type'}` : null
    return { problem, cache: res.headers.get('x-og-cache'), bytes }
  }
  const first = await read(imageHost)
  const second = await read(imageHost)
  for (const image of [first, second]) {
    if (image.problem)
      return fail(`The social image ${image.problem}.`)
  }
  if (!first.bytes.equals(second.bytes))
    return fail('The social image changed between two requests on this host.')

  const other = await read(compareHost)
  if (other.problem)
    return fail(`The social image's URL ${other.problem} on ${compareHost}.`)
  if (other.bytes.equals(first.bytes))
    return fail(`${compareHost} was served the social image of this host.`)

  const cached = second.cache === 'HIT' ? 'the second from the image cache' : 'drawn afresh'
  return {
    id: 'image',
    status: 'pass',
    detail: `Both requests got this host's own image (${cached}), and ${compareHost} draws its own for the same URL.`,
  }
}

/**
 * Runs the leak report for one host, with `fetch` requesting paths as that
 * host.
 */
export async function checkHost(options: {
  host: string
  port: string | null
  fetch: PathFetcher
  /** Requests paths as another host, for the cookie check. */
  fetchAs: HostFetcher
  /** The other hosts of the sea, which must refuse this host's session cookie. */
  otherHosts: string[]
  /** What this host's sitemap and social image must name. */
  site: LeakSite
  canaries: Canary[]
  tideHost?: string
  now?: () => Date
}): Promise<HostLeakReport> {
  const { host, port, fetch, fetchAs, site, canaries, now = () => new Date() } = options

  let pages: Page[] = []
  let cache: LeakCheck
  try {
    const result = await checkCache({ host, port, tideHost: options.tideHost ?? host, rootDomain: site.rootDomain, fetch, now })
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

  // Before the payload check too, so the sitemap and robots.txt are searched.
  // The dev preview uses the requested origin for both XML and OG images.
  // Built servers always publish on the canonical host, including on aliases.
  const previewHost = import.meta.dev && host !== site.host ? host : undefined
  let sitemap: LeakCheck
  try {
    const result = await checkSitemap({ siteHost: site.host, previewHost, side: site.side, fetch })
    sitemap = result.check
    pages.push(...result.pages)
  }
  catch (error) {
    sitemap = { id: 'sitemap', status: 'fail', detail: errorDetail(error) }
  }

  let image: LeakCheck
  try {
    image = await checkImage({ siteHost: site.host, previewHost, compareHost: site.compareHost, fetch, fetchAs })
  }
  catch (error) {
    image = { id: 'image', status: 'fail', detail: errorDetail(error) }
  }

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
  return { host, port, checkedAt: now().toISOString(), checks: [cache, payload, cookie, ledgerCheck, sitemap, image] }
}
