import type { SeaLeakRun, SeaLeakSummary } from '../../shared/types/leaks'
import type { RandomIndex } from '../../shared/utils/captain-names'
import { cryptoRandomIndex } from '../../shared/utils/captain-names'
import { BAY_PORTS, OPERATOR_SUBDOMAIN, portAliasPlaces, portDomainOf, portPlace, schemeFor, splitPlace } from '../../shared/utils/hosts'
import type { SitemapSide } from '../../shared/utils/site'
import { ROOT_DOMAIN } from '../data/sea'
import type { PathInit } from './leaks'

const LATEST_KEY = 'latest'
const LAST_FAILURE_KEY = 'last-failure'

let running: Promise<SeaLeakRun> | null = null

/** A host of the sea: the apex, its `www`, the operator host, or a port's, seeded or founded. */
export interface SeaHost {
  /** The host, followed by the path prefix of a port in the bay (`portPlace`). */
  host: string
  port: string | null
  founded: boolean
}

/**
 * The hosts of the sea under a root domain: the apex, its `www`, the
 * operator host and every port, at the place `portPlace` names, so the far
 * island on its own domain and the port in the bay below its prefix on the
 * root domain. A run checks them under `leaking.fyi`.
 */
export function listSeaHosts(rootDomain: string = ROOT_DOMAIN): SeaHost[] {
  return [
    { host: rootDomain, port: null, founded: false },
    { host: `www.${rootDomain}`, port: null, founded: false },
    { host: `${OPERATOR_SUBDOMAIN}.${rootDomain}`, port: null, founded: false },
    ...listPorts().map(port => ({ host: portPlace(port.public.slug, rootDomain), port: port.id, founded: !!port.public.founded })),
  ]
}

/** What a host's sitemap and social image must name, as the leak report checks them. */
export interface LeakSite {
  /** The place the host's site config names. */
  host: string
  side: SitemapSide
  /** A place whose social image differs from this host's. */
  compareHost: string
  /** The root domain, on which the places of the bay lie below their prefixes. */
  rootDomain: string
  /**
   * The places of the bay whose sitemaps this host's `robots.txt` names, as
   * crawlers read `robots.txt` only at the root of a host: the apex's.
   */
  baySitemaps: string[]
}

/**
 * What the sitemap and the social image of a host of the sea must name: a
 * port names its own place, or its own domain if it has one, which its site
 * URL names on every host, and serves a port's pages; the apex and `www` name
 * the apex, serve its pages, and name the sitemap of every port in the bay in
 * their `robots.txt`; the operator host names itself and serves neither
 * side's. The image of each is compared with the apex's, or, on the apex,
 * with the port `comparePort`'s, whose images differ from it.
 */
export function leakSiteOf(seaHost: { host: string, port: string | null }, rootDomain: string, comparePort: string): LeakSite {
  const site = { rootDomain, baySitemaps: [] as string[] }
  if (seaHost.port)
    return { ...site, host: portDomainOf(seaHost.port) ?? seaHost.host, side: 'port', compareHost: rootDomain }
  if (seaHost.host === rootDomain || seaHost.host === `www.${rootDomain}`) {
    const baySitemaps = BAY_PORTS.map(id => portPlace(id, rootDomain))
    return { ...site, baySitemaps, host: rootDomain, side: 'apex', compareHost: portPlace(comparePort, rootDomain) }
  }
  return { ...site, host: seaHost.host, side: 'neither', compareHost: rootDomain }
}

/** How many founded ports' hosts a cookie check sends this host's cookie to. */
export const FOUNDED_HOSTS_SAMPLED = 3

/**
 * The hosts that must refuse the session cookie of `host`: the apex, its
 * `www`, the operator host, every seeded port, a random few founded ports,
 * and `aliases`, the places that answer as a port away from its home: the
 * subdomain of the far island, and the subdomain of the port in the bay and
 * the bay on `www`. With up to 200 founded ports, sending
 * every host's cookie to every other host would make a run across the sea
 * quadratic; founded ports are served by the same code, and a different few
 * are checked each time.
 */
export function otherSeaHosts(seaHosts: readonly SeaHost[], host: string, random: RandomIndex = cryptoRandomIndex, aliases: readonly string[] = []): string[] {
  const others = seaHosts.filter(other => other.host !== host)
  const founded = others.filter(other => other.founded)
  const sampled: SeaHost[] = []
  while (sampled.length < FOUNDED_HOSTS_SAMPLED && founded.length)
    sampled.push(...founded.splice(random(founded.length), 1))
  return [...others.filter(other => !other.founded), ...sampled].map(other => other.host).concat(aliases.filter(alias => alias !== host))
}

/**
 * The scheme an in-process request names for `host`: the one its visitors
 * use, `https` in production and `http` in development and on a local host.
 * Cached routes keep an entry per scheme (`trustForwardedProto`), so the leak
 * report must ask for the entries that visitors are handed.
 */
export function visitorProtocol(host: string, production: boolean = !import.meta.dev): 'http' | 'https' {
  return schemeFor(host, 'http:', production) === 'https:' ? 'https' : 'http'
}

/**
 * Fetches a path of this app in-process as any host, with nobody's cookies.
 * The host is a place: a port in the bay is reached below its path prefix.
 *
 * A plain `GET` goes through the module's `tenantFetchAs()`, a request of
 * its own with no visitor's cookies and no enclosing tenant. It sends no
 * method, header or body of the caller's, so the checks that sign a captain
 * on, or show one host the cookie of another, go to Nitro's `localFetch`
 * with the host and the scheme in their headers.
 */
export function fetchAsHost(place: string, path: string, init: PathInit = {}): Promise<Response> {
  const { host, prefix } = splitPlace(place)
  const protocol = visitorProtocol(host)
  if (!init.method && !init.headers && !init.body)
    return tenantFetchAs(host, prefix + path, { protocol })
  return useNitroApp().localFetch(prefix + path, { ...init, headers: { ...init.headers, host, 'x-forwarded-proto': protocol } })
}

/**
 * Runs the leak report across every host and stores the result.
 *
 * Hosts are checked one after another, each requesting the cached `/` right
 * after the host before it did, so a cache that mixed up hosts would hand one
 * host's page to the next. Requests stay in-process, as each host by name
 * (`fetchAsHost`), as there is no request of a visitor to take a tenant from.
 * A run that is under way is shared rather than started twice.
 */
export function runSeaLeakCheck(): Promise<SeaLeakRun> {
  running ??= run().finally(() => {
    running = null
  })
  return running
}

async function run(): Promise<SeaLeakRun> {
  const canaries = listCanaries()
  const startedAt = new Date().toISOString()
  const seaHosts = listSeaHosts()
  const comparePort = listSeededPorts()[0]!.id
  const hosts = []
  for (const { host, port, founded } of seaHosts) {
    const report = await checkHost({
      host,
      port,
      canaries,
      fetch: (path, init) => fetchAsHost(host, path, init),
      fetchAs: fetchAsHost,
      otherHosts: otherSeaHosts(seaHosts, host, cryptoRandomIndex, portAliasPlaces(ROOT_DOMAIN)),
      site: leakSiteOf({ host, port }, ROOT_DOMAIN, comparePort),
    })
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
