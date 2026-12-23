import type { HostLeakResult, SeaLeakRun, SeaLeakSummary } from '../../shared/types/leaks'
import type { RandomIndex } from '../../shared/utils/captain-names'
import { cryptoRandomIndex } from '../../shared/utils/captain-names'
import { ISLE_DOMAIN, OPERATOR_SUBDOMAIN, SEA_ROOT_DOMAIN } from '../../shared/utils/hosts'
import type { Canary, LeakSite, PathInit } from './leaks'
import { SCANNED_PATHS, TIDE_PATHS, visitorProtocol } from './leaks'

const ISLE_ALIAS = `isle.${SEA_ROOT_DOMAIN}`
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
    ...(rootDomain === SEA_ROOT_DOMAIN ? [{ host: ISLE_ALIAS, port: 'isle', founded: false }] : []),
  ]
}

export function leakSiteOf(seaHost: { host: string, port: string | null }, rootDomain: string, comparePort: string): LeakSite {
  if (seaHost.port) {
    const host = seaHost.host === ISLE_ALIAS ? ISLE_DOMAIN : seaHost.host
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

const reads = new Set([...TIDE_PATHS, '/', '/robots.txt', '/sitemap.xml', '/api/captain', '/api/market', ...SCANNED_PATHS])

if (import.meta.dev)
  reads.add('/sitemap.xml?canonical')

/** Dispatch only report operations. Never copy a visitor's headers or request context. */
export function createSeaProbe(hosts: readonly SeaHost[], root: string, request?: URL) {
  const allowed = new Map(hosts.map(entry => [entry.host, entry]))

  // The run snapshots its directory once. A sampled founding can close
  // before the next cookie check. Never transfer its place to a new owner.
  function retired(host: string) {
    const entry = allowed.get(host)
    return !!entry?.founded && !!entry.port && !findFoundedPort(useDatabase(), entry.port)
  }

  // Only the live tide comparison follows the visitor's authority. Rebuild
  // it from an allowed host, preserving the port in development simulation.
  function tideHost(host: string) {
    if (request && (request.hostname === host || request.hostname === `${host}.`))
      return request.host
    return root === 'localhost' && request?.port ? `${host}:${request.port}` : host
  }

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
    const send = () => useNitroApp().localFetch(path, { method, headers, body: init.body })
    return method === 'POST' ? probeSignOn.run(true, send) : send()
  }

  return (host: string, port: string | null, canaries: Canary[]) => checkHost({
    host,
    port,
    canaries,
    tideHost: tideHost(host),
    fetch: (path, init) => fetchAs(host, path, init),
    fetchAs,
    otherHosts: otherSeaHosts(hosts, host),
    retired,
    site: leakSiteOf({ host, port }, root, 'coral'),
  })
}

/** Concurrent callers share the same sea-wide run. */
export function runSeaLeakCheck(source: SeaLeakRun['source'] = 'scheduled'): Promise<SeaLeakRun> {
  running ??= run(source).finally(() => {
    running = null
  })
  return running
}

async function run(source: SeaLeakRun['source']): Promise<SeaLeakRun> {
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
    source,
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

// Allow the next ten-minute run time to finish before marking a check overdue.
const MAX_CHECK_AGE_MS = 20 * 60 * 1000

/** Whether a check is overdue for its next run. A time that cannot be read, or lies ahead, is too. */
function isOutdated(checkedAt: string): boolean {
  const age = Date.now() - Date.parse(checkedAt)
  return !Number.isFinite(age) || age < 0 || age >= MAX_CHECK_AGE_MS
}

/** Reading the log must never start a run, even on a fresh deployment. */
export async function latestHostResult(host: string, port: string | null): Promise<HostLeakResult> {
  const run = await useStorage('leaks').getItem<SeaLeakRun>(LATEST_KEY)
  if (!run)
    return { status: 'missing' }
  if (run.build !== currentBuild())
    return { status: 'outdated', checkedAt: run.finishedAt }

  const report = run.hosts.find(entry => entry.host === host)
  if (!report)
    return { status: 'missing' }
  if (report.port !== port)
    return { status: 'previous-owner' }

  if (isOutdated(report.checkedAt))
    return { status: 'outdated', checkedAt: report.checkedAt }
  return { status: 'current', report, source: run.source }
}

/**
 * The latest run and the latest that failed. The latest run must be one of
 * this build: when there is none yet, or the one kept was made by an earlier
 * build, such as the one before a deploy, a run is made first, so the page
 * never shows the checks of code that no longer runs as current. A run of
 * this build that is overdue for the next is marked outdated instead: a visit
 * must not hide that the scheduled checks stopped. The last failure is kept
 * across builds: it is the record of what once leaked.
 */
export async function getSeaLeakSummary(): Promise<SeaLeakSummary> {
  const storage = useStorage('leaks')
  const kept = await storage.getItem<SeaLeakRun>(LATEST_KEY)
  const latest = kept?.build === currentBuild() ? kept : await runSeaLeakCheck('on-demand')
  const lastFailure = await storage.getItem<SeaLeakRun>(LAST_FAILURE_KEY)
  return { latest, outdated: isOutdated(latest.finishedAt), lastFailure }
}
