import type { HostLeakReport, LeakCheck } from '../../shared/types/leaks'
import { checkCache } from '../leak-checks/cache'
import type { Canary, HostFetcher, LeakSite, PathFetcher, ReadPath } from '../leak-checks/common'
import { errorDetail } from '../leak-checks/common'
import { checkLedger } from '../leak-checks/ledger'
import { canaryScan, checkPayload } from '../leak-checks/payload'
import { checkCookie } from '../leak-checks/session'
import { checkImage, checkSitemap } from '../leak-checks/site'

export { readForeignSchemeLink, readRenderMark, readTideMark, TIDE_PATHS } from '../leak-checks/cache'
export type { Canary, HostFetcher, LeakSite, PathFetcher, PathInit } from '../leak-checks/common'
export { visitorProtocol } from '../leak-checks/common'
export { SCANNED_PATHS } from '../leak-checks/payload'
export { parseSetCookie, sessionCookieProblem } from '../leak-checks/session'
export { readCanonical, readOgImage, readRobotsSitemaps, readSitemapGeneratedAt, readSitemapLocs } from '../leak-checks/site'

async function run(id: LeakCheck['id'], probe: () => Promise<LeakCheck>): Promise<LeakCheck> {
  try {
    return await probe()
  }
  catch (error) {
    return { id, status: 'fail', detail: errorDetail(error) }
  }
}

/** Run all six checks for one address, sharing only the probe's own session and canary scan. */
export async function checkHost(options: {
  host: string
  port: string | null
  fetch: PathFetcher
  fetchAs: HostFetcher
  otherHosts: string[]
  retired?: (host: string) => boolean
  site: LeakSite
  canaries: Canary[]
  tideHost?: string
  now?: () => Date
}): Promise<HostLeakReport> {
  const { host, port, site, canaries, now = () => new Date() } = options
  const scan = canaryScan(canaries)
  async function read(path: string, response: Response) {
    const body = await response.text().catch((error) => {
      // Keep the sign-on headers so an unreadable 201 still reaches sign-off.
      if (path === '/api/captain' && response.status === 201)
        return ''
      throw error
    })
    scan.inspect(path, body)
    return { status: response.status, headers: response.headers, body }
  }
  const fetch: ReadPath = async (path, init) => read(path, await options.fetch(path, init))
  const cache = await run('cache', () => checkCache({
    host, port, tideHost: options.tideHost ?? host, rootDomain: site.rootDomain, fetch, now,
  }))

  // The ledger needs the same temporary captain, before the cookie probe signs off.
  let ledger: LeakCheck | undefined
  const readLedger = (jar: Record<string, string> | null) => run('ledger', () => checkLedger({ port, site, fetch, jar }))
  const cookie = await run('cookie', () => checkCookie({
    host, port, site, fetch, otherHosts: options.otherHosts,
    readCaptain: async (target, headers) => {
      if (options.retired?.(target))
        return null
      const reply = await read('/api/captain', await options.fetchAs(target, '/api/captain', { headers }))
      // A closure during the request can also produce a 404. Scan it first.
      return reply.status === 404 && options.retired?.(target) ? null : reply
    },
    whileSignedOn: async (jar) => {
      ledger = await readLedger(jar)
    },
  }))
  ledger ??= await readLedger(null)

  // Dev previews use the requested alias. Built servers publish on the canonical host.
  const previewHost = import.meta.dev && host !== site.host ? host : undefined
  const sitemap = await run('sitemap', () => checkSitemap({ siteHost: site.host, previewHost, side: site.side, fetch }))
  const image = await run('image', () => checkImage({
    siteHost: site.host, previewHost, compareHost: site.compareHost, fetch, fetchAs: options.fetchAs, inspect: scan.inspect,
  }))
  const payload = await run('payload', () => checkPayload({ host, port, side: site.side }, fetch, scan))
  const checks = [cache, payload, cookie, ledger, sitemap, image]
  // A diagnostic may quote a link or render mark from a compromised response.
  for (const check of checks) {
    if (canaries.some(({ value }) => check.detail.includes(value) || check.tideRenderId?.includes(value))) {
      check.detail = 'The response contained a private canary. See the public data check.'
      check.status = 'fail'
      delete check.tideRenderId
    }
  }
  return { host, port, checkedAt: now().toISOString(), checks }
}
