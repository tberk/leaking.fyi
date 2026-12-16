import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { HostLeakReport, SeaLeakRun, SeaLeakSummary } from '../../shared/types/leaks'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { setupApp } from './setup'
import { hostOf } from './sea'

const hosts = ['leaking.fyi', 'www.leaking.fyi', 'harbourmaster.leaking.fyi', ...seededPorts.map(port => hostOf(port.id))]

function statuses(report: HostLeakReport) {
  return Object.fromEntries(report.checks.map(check => [check.id, check.status]))
}

/**
 * A clean report before any trade: the apex has no ledger to hold another
 * port's trades, and a port's ledger is empty, checked the same way, and passes.
 */
function clean() {
  return { cache: 'pass', payload: 'pass', cookie: 'pass', ledger: 'pass', sitemap: 'pass', image: 'pass' }
}

describe('the leak report', async () => {
  await setupApp()

  it.each(hosts)('passes on %s', async (host) => {
    const res = await fetchWithHost('/api/leaks', host)
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    const report = JSON.parse(res.body) as HostLeakReport
    expect(report.host).toBe(host)
    expect(statuses(report)).toEqual(clean())
    // No trade has been made yet: a port's empty ledger passes, and says so.
    if (report.port)
      expect(report.checks.find(check => check.id === 'ledger')?.detail).toBe('The ledger answers for this port only and has no trades yet, and a stranger is told no prices.')
  })

  it('passes across the sea', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(true)
    expect(summary.latest?.hosts.map(report => report.host)).toEqual(hosts)
    expect(summary.latest?.hosts.map(statuses)).toEqual(hosts.map(() => clean()))
    expect(summary.lastFailure).toBeNull()
  })

  it('checks the cache entries that visitors are handed, over HTTPS', async () => {
    const summary = JSON.parse((await fetchWithHost('/api/leaks/sea', 'leaking.fyi')).body) as SeaLeakSummary
    const host = hostOf('saltwick')
    const detail = summary.latest!.hosts.find(report => report.host === host)!.checks.find(check => check.id === 'cache')!.detail
    const checkedAt = /rendered at (\S+?)\.?$/.exec(detail)?.[1]
    expect(checkedAt).toBeTruthy()
    const renderedAt = async (headers: Record<string, string>) =>
      /data-rendered-at="([^"]+)"/.exec((await fetchWithHost('/', host, headers)).body)?.[1]
    // The run names each host's scheme as its proxy would, so it reads the
    // entry of an HTTPS visitor, not one of its own over plain HTTP.
    expect(await renderedAt({ 'x-forwarded-proto': 'https' })).toBe(checkedAt)
    expect(await renderedAt({})).not.toBe(checkedAt)
  })

  it('shows the run on /leaks', async () => {
    const res = await fetchWithHost('/leaks', 'leaking.fyi', { accept: 'text/html' })
    expect(res.body).toContain('Nothing leaks.')
    for (const host of hosts)
      expect(res.body).toContain(`data-host="${host}"`)
  })
})

// The report is only worth its passes if it fails on a real leak. Without
// `cache.varyByHost`, Nitro keys the cached / by path alone, so every host
// after the first gets the first host's page. A `cacheKey` of its own makes
// the social images' cache keep one image for every host likewise.
describe('the leak report, when the cache is shared by every host', async () => {
  await setupApp({ build: 'sharedCache' })

  it('fails the cache and image checks, and keeps the run as the last failure', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(false)
    const failed = summary.latest!.hosts.filter(report => statuses(report).cache === 'fail')
    expect(failed.length).toBeGreaterThan(0)
    // Each host's image is compared with another host's, which is served the
    // image cached first; a host handed another's cached / names that host's image.
    const images = summary.latest!.hosts.map(report => report.checks.find(check => check.id === 'image')!)
    expect(images.map(image => image.status)).toEqual(summary.latest!.hosts.map(() => 'fail'))
    expect(images.some(image => image.detail.endsWith(' was served the social image of this host.'))).toBe(true)
    expect(summary.lastFailure?.startedAt).toBe(summary.latest?.startedAt)
  })
})

// Without the sea's secret, no captain can sign on, and the cookie check says
// so on every port rather than passing for want of a cookie.
describe('the leak report, when the server has no secret', async () => {
  await setupApp({ runtimeConfig: { seaSecret: '' } })

  it('fails the cookie check on the ports, and passes it on the apex', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(false)
    for (const report of summary.latest!.hosts) {
      const cookie = report.checks.find(check => check.id === 'cookie')
      expect(cookie).toMatchObject(report.port
        ? { status: 'fail', detail: 'Signing on answered 503.' }
        : { status: 'pass' })
    }
  })
})

// A deploy keeps the runs of the build before it on the volume. The latest of
// them must not pass for the checks of the code that runs now.
describe('the leak report, after a deploy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-leaks-'))
  const earlier = (build: string | undefined, passed: boolean): SeaLeakRun => ({
    ...(build && { build }),
    startedAt: '2026-12-01T00:00:00.000Z',
    finishedAt: '2026-12-01T00:00:01.000Z',
    passed,
    hosts: [],
  })
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'latest'), JSON.stringify(earlier('an-earlier-build', true)))
  writeFileSync(join(dir, 'last-failure'), JSON.stringify(earlier(undefined, false)))
  await setupApp({ runtimeConfig: { leakRuns: { dir } } })

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('runs the report again rather than show a run of another build, and keeps the last failure', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.build).toBeTruthy()
    expect(summary.latest?.build).not.toBe('an-earlier-build')
    expect(summary.latest?.startedAt).not.toBe('2026-12-01T00:00:00.000Z')
    expect(summary.latest?.hosts.map(report => report.host)).toEqual(hosts)
    expect(summary.lastFailure?.finishedAt).toBe('2026-12-01T00:00:01.000Z')

    // The new run is kept, and shown from then on without running again.
    const again = JSON.parse((await fetchWithHost('/api/leaks/sea', 'leaking.fyi')).body) as SeaLeakSummary
    expect(again.latest?.startedAt).toBe(summary.latest?.startedAt)
  })
})
