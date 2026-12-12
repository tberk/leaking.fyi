import type { SeaLeakRun, SeaLeakSummary } from '../../shared/types/leaks'
import { ROOT_DOMAIN, seededPorts } from '../data/sea'

const LATEST_KEY = 'latest'
const LAST_FAILURE_KEY = 'last-failure'

let running: Promise<SeaLeakRun> | null = null

/** The hosts a run checks: the apex, its `www` and every port. */
export function listSeaHosts(): { host: string, port: string | null }[] {
  return [
    { host: ROOT_DOMAIN, port: null },
    { host: `www.${ROOT_DOMAIN}`, port: null },
    ...seededPorts.map(port => ({ host: `${port.id}.${ROOT_DOMAIN}`, port: port.id })),
  ]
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
  const nitro = useNitroApp()
  const canaries = listCanaries()
  const startedAt = new Date().toISOString()
  const hosts = []
  for (const { host, port } of listSeaHosts()) {
    hosts.push(await checkHost({
      host,
      port,
      canaries,
      fetch: path => nitro.localFetch(path, { headers: { host } }),
    }))
  }
  const result: SeaLeakRun = {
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

/** The latest run and the latest that failed, running one first if there is none yet. */
export async function getSeaLeakSummary(): Promise<SeaLeakSummary> {
  const storage = useStorage('leaks')
  const latest = await storage.getItem<SeaLeakRun>(LATEST_KEY) ?? await runSeaLeakCheck()
  const lastFailure = await storage.getItem<SeaLeakRun>(LAST_FAILURE_KEY)
  return { latest, lastFailure }
}
