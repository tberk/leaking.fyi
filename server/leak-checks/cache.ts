import { setTimeout } from 'node:timers/promises'
import { parse } from 'devalue'
import type { TideObservation } from '../../shared/utils/tides'
import { readTideDocument, TIDE_SWR_SECONDS } from '../../shared/utils/tides'
import type { LeakCheck } from '../../shared/types/leaks'
import { FARISLE_DOMAIN } from '../../shared/utils/hosts'
import type { ReadPath } from './common'
import { errorDetail, ProbeFailure } from './common'
import { decodeXml, readCanonical } from './site'

const ABSOLUTE_HREF_RE = /href="(https?:\/\/[^"]*)"/g
const RENDER_MARK_RE = /data-rendered-host="([^"]*)"[^>]*?data-rendered-at="([^"]*)"/

/**
 * Reads the render mark of `/`: the host the page was rendered for and when.
 * A cached copy keeps the mark of the render it came from.
 */
export function readRenderMark(html: string): { host: string, at: string } | null {
  const match = RENDER_MARK_RE.exec(html)
  return match ? { host: match[1]!, at: match[2]! } : null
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

/** HTML and Nuxt's extracted data render independently. Read each one's own stamp. */
export function readTideMark(path: string, body: string): TideObservation | null {
  if (path === '/tides')
    return readTideDocument(body)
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
  fetch: ReadPath
  now: () => Date
}

async function checkTides(path: string, probe: CacheProbe) {
  const { tideHost: host, port, rootDomain, fetch, now } = probe
  let stale: string | undefined
  let fresh: TideObservation | undefined
  // The first request after expiry can start a background fill. Bound retries
  // and validate even stale replies before letting the next one replace them.
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await fetch(path)
    const body = res.body
    if (res.status !== 200)
      throw new ProbeFailure(`${path} answered ${res.status}`)
    const mark = readTideMark(path, body)
    const age = now().getTime() - Date.parse(mark?.at ?? '')
    if (typeof mark?.id !== 'string' || !mark.id || typeof mark.at !== 'string' || !Number.isFinite(age) || age < 0)
      throw new ProbeFailure(`${path} carries no valid render mark`)
    if (mark.port !== port || mark.host !== host)
      throw new ProbeFailure(`${path} belongs to ${mark.port} on ${mark.host}, expected ${port} on ${host}`)
    const policy = res.headers.get('cache-control')?.split(',').map(directive => directive.trim())
    if (!policy?.includes(`s-maxage=${TIDE_SWR_SECONDS}`) || !policy.includes('stale-while-revalidate') || res.headers.has('set-cookie'))
      throw new ProbeFailure(`${path} lacks the public ${TIDE_SWR_SECONDS}s SWR policy or sets a cookie`)
    if (path === '/tides' && readForeignSchemeLink(body, rootDomain))
      throw new ProbeFailure('/tides links to the sea with a different scheme')

    if (age >= TIDE_SWR_SECONDS * 1000) {
      stale = mark.id
      fresh = undefined
      await setTimeout(40)
      continue
    }
    if (mark.id === stale)
      throw new ProbeFailure(`${path} reused an expired render ID`)
    if (fresh) {
      if (fresh.id === mark.id && fresh.at === mark.at)
        return { stale, id: mark.id }
      if (now().getTime() - Date.parse(fresh.at) < TIDE_SWR_SECONDS * 1000)
        throw new ProbeFailure(`${path} changed within the fresh window`)
      stale = fresh.id
    }
    fresh = mark
  }
  throw new ProbeFailure(`${path} did not settle on a fresh render after expiry`)
}

/** The chart, quays and operator page must always be fresh and belong to this host. */
export async function checkCache(probe: CacheProbe): Promise<LeakCheck> {
  const { host, port, tideHost, rootDomain, fetch } = probe
  let renderedAt = ''
  const fail = (detail: string) => ({ id: 'cache', status: 'fail', detail } satisfies LeakCheck)

  for (let i = 0; i < 2; i++) {
    const res = await fetch('/')
    const body = res.body
    if (res.status !== 200)
      return fail(`/ answered ${res.status}.`)
    const mark = readRenderMark(body)
    if (!mark || !Number.isFinite(Date.parse(mark.at)))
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
        const { stale, id } = await checkTides(path, probe)
        if (path === '/tides')
          tideRenderId = id
        hits.push(`${path === '/tides' ? 'Page' : 'Payload'} ${stale ? `revalidated ${stale}, then ` : ''}hit ${id}.`)
      }
    }
    catch (error) {
      return fail(errorDetail(error))
    }
    const detail = `Both homepage responses named ${host} and specified no-store. Tide Report for ${port} on ${tideHost} (${TIDE_SWR_SECONDS}s SWR). ${hits.join(' ')}`
    return { id: 'cache', status: 'pass', detail, tideRenderId }
  }
  const detail = `Both homepage responses named ${host} and specified no-store. Last rendered at ${renderedAt}.`
  return { id: 'cache', status: 'pass', detail }
}
