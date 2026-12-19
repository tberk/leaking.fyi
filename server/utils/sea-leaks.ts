import type { SeaLeakRun, SeaLeakSummary } from '../../shared/types/leaks'
import type { RandomIndex } from '../../shared/utils/captain-names'
import { cryptoRandomIndex } from '../../shared/utils/captain-names'
import { FARISLE_DOMAIN, OPERATOR_SUBDOMAIN, SEA_ROOT_DOMAIN, isLoopbackHost } from '../../shared/utils/hosts'
import type { SitemapSide } from '../../shared/utils/site'
import type { Canary, PathInit } from './leaks'
import { SCANNED_PATHS, TIDE_PATHS } from './leaks'

const LATEST_KEY = 'latest'
const LAST_FAILURE_KEY = 'last-failure'

let running: Promise<SeaLeakRun> | null = null

/** A host of the sea: the apex, its `www`, the operator host, or a port's, seeded or founded. */
export interface SeaHost {
  host: string
  port: string | null
  founded: boolean
}

export function listSeaHosts(rootDomain: string): SeaHost[] {
  return [
    { host: rootDomain, port: null, founded: false },
    { host: `www.${rootDomain}`, port: null, founded: false },
    { host: `${OPERATOR_SUBDOMAIN}.${rootDomain}`, port: null, founded: false },
    ...seaPorts().map((port) => {
      const url = getTenantUrl(port)
      if (!url)
        throw new Error('Missing port address')
      return { host: new URL(url).hostname, port: port.id, founded: !!port.public.founded }
    }),
    ...(rootDomain === SEA_ROOT_DOMAIN ? [{ host: `farisle.${rootDomain}`, port: 'farisle', founded: false }] : []),
  ]
}

export interface LeakSite {
  host: string
  side: SitemapSide
  compareHost: string
  rootDomain: string
}

export function leakSiteOf(seaHost: { host: string, port: string | null }, rootDomain: string, comparePort: string): LeakSite {
  if (seaHost.port) {
    const host = seaHost.port === 'farisle' && rootDomain === SEA_ROOT_DOMAIN ? FARISLE_DOMAIN : seaHost.host
    return { rootDomain, host, side: 'port', compareHost: rootDomain }
  }
  if (seaHost.host === rootDomain || seaHost.host === `www.${rootDomain}`)
    return { rootDomain, host: rootDomain, side: 'apex', compareHost: `${comparePort}.${rootDomain}` }
  return { rootDomain, host: seaHost.host, side: 'neither', compareHost: rootDomain }
}

/** How many founded ports' hosts a cookie check sends this host's cookie to. */
export const FOUNDED_HOSTS_SAMPLED = 3

/**
 * The hosts that must refuse the session cookie of `host`: the apex, its
 * `www`, the operator host, every seeded port, a random few founded ports,
 * and any serving aliases. With up to 200 founded ports, sending
 * every host's cookie to every other host would make a run across the sea
 * quadratic; founded ports are served by the same code, and a different few
 * are checked each time.
 */
export function otherSeaHosts(seaHosts: readonly SeaHost[], host: string, random: RandomIndex = cryptoRandomIndex): string[] {
  const others = seaHosts.filter(other => other.host !== host)
  const founded = others.filter(other => other.founded)
  const sampled: SeaHost[] = []
  while (sampled.length < FOUNDED_HOSTS_SAMPLED && founded.length)
    sampled.push(...founded.splice(random(founded.length), 1))
  return [...others.filter(other => !other.founded), ...sampled].map(other => other.host)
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

const reads = new Set([...TIDE_PATHS, '/', '/robots.txt', '/sitemap.xml', '/api/captain', '/api/market', ...SCANNED_PATHS])

/** Dispatch only report operations. Never copy a visitor's headers or request context. */
export function createSeaProbe(hosts: readonly SeaHost[], root: string, localPort = '') {
  const allowed = new Set(hosts.map(entry => entry.host))
  const tideHost = (host: string) => root === 'localhost' && localPort ? `${host}:${localPort}` : host
  function fetchAs(host: string, path: string, init: PathInit = {}) {
    const method = init.method ?? 'GET'
    const read = method === 'GET' && (reads.has(path) || /^\/_og\/d\/[^/?#\\]+\.png(?:\?[^#]*)?$/.test(path))
    const write = path === '/api/captain' && (method === 'POST' || method === 'DELETE')
    if (!allowed.has(host) || (!read && !write))
      throw new Error('Unsupported leak probe')
    const headers: Record<string, string> = { host: path.startsWith('/tides') ? tideHost(host) : host }
    if (visitorProtocol(host) === 'https')
      headers['x-forwarded-proto'] = 'https'
    if (init.headers?.cookie)
      headers.cookie = init.headers.cookie
    if (method === 'POST')
      headers['content-type'] = 'application/json'
    return useNitroApp().localFetch(path, { method, headers, body: init.body })
  }

  return (host: string, port: string | null, canaries: Canary[]) => checkHost({
    host,
    port,
    canaries,
    tideHost: tideHost(host),
    fetch: (path, init) => fetchAs(host, path, init),
    fetchAs,
    otherHosts: otherSeaHosts(hosts, host),
    site: leakSiteOf({ host, port }, root, 'saltwick'),
  })
}

/** Concurrent callers share the same sea-wide run. */
export function runSeaLeakCheck(): Promise<SeaLeakRun> {
  running ??= run().finally(() => {
    running = null
  })
  return running
}

async function run(): Promise<SeaLeakRun> {
  const canaries = listCanaries()
  const startedAt = new Date().toISOString()
  const root = useAppConfig().seaRoot
  const seaHosts = listSeaHosts(root)
  const probe = createSeaProbe(seaHosts, root)
  const hosts = []
  for (const { host, port, founded } of seaHosts) {
    const report = await probe(host, port, canaries)
    // A founded port closed or abandoned while the run checked it is no host
    // of the sea any more, and its checks failed for that alone: it is left out.
    if (founded && port && !findFoundedPort(useDatabase(), port))
      continue
    hosts.push(report)
  }
  const result: SeaLeakRun = {
    build: currentBuild(),
    startedAt,
    finishedAt: new Date().toISOString(),
    passed: hosts.every(report => report.checks.every(check => check.status !== 'fail')),
    hosts,
  }

  const storage = useStorage('leaks')
  await storage.setItem(LATEST_KEY, result)
  if (!result.passed)
    await storage.setItem(LAST_FAILURE_KEY, result)
  return result
}

/** The build of this server, which every run records. */
function currentBuild(): string {
  return useRuntimeConfig().app.buildId
}

/**
 * The latest run and the latest that failed. The latest run must be one of
 * this build: when there is none yet, or the one kept was made by an earlier
 * build, such as the one before a deploy, a run is made first, so the page
 * never shows the checks of code that no longer runs as current. The last
 * failure is kept across builds: it is the record of what once leaked.
 */
export async function getSeaLeakSummary(): Promise<SeaLeakSummary> {
  const storage = useStorage('leaks')
  const kept = await storage.getItem<SeaLeakRun>(LATEST_KEY)
  const latest = kept?.build === currentBuild() ? kept : await runSeaLeakCheck()
  const lastFailure = await storage.getItem<SeaLeakRun>(LAST_FAILURE_KEY)
  return { latest, lastFailure }
}
