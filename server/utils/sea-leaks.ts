import type { SeaLeakRun, SeaLeakSummary } from '../../shared/types/leaks'
import { ROOT_DOMAIN, seededPorts } from '../data/sea'
import type { PathInit } from './leaks'

const LATEST_KEY = 'latest'
const LAST_FAILURE_KEY = 'last-failure'

let running: Promise<SeaLeakRun> | null = null

/**
 * The hosts of the sea under a root domain: the apex, its `www` and every
 * port. A run checks them under `leaking.fyi`.
 */
export function listSeaHosts(rootDomain: string = ROOT_DOMAIN): { host: string, port: string | null }[] {
  return [
    { host: rootDomain, port: null },
    { host: `www.${rootDomain}`, port: null },
    ...seededPorts.map(port => ({ host: `${port.id}.${rootDomain}`, port: port.id })),
  ]
}

/** Fetches a path of this app in-process as any host, with nobody's cookies. */
export function fetchAsHost(host: string, path: string, init: PathInit = {}): Promise<Response> {
  return useNitroApp().localFetch(path, { ...init, headers: { ...init.headers, host } })
}

/**
 * Runs the leak report across every host and stores the result.
 *
 * Hosts are checked one after another, each requesting the cached `/` right
 * after the host before it did, so a cache that mixed up hosts would hand one
 * host's page to the next. Requests stay in-process, with the host in the
 * `Host` header, as there is no request of a visitor to take a tenant from.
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
  const hosts = []
  for (const { host, port } of seaHosts) {
    hosts.push(await checkHost({
      host,
      port,
      canaries,
      fetch: (path, init) => fetchAsHost(host, path, init),
      fetchAs: fetchAsHost,
      otherHosts: seaHosts.map(other => other.host).filter(other => other !== host),
    }))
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
