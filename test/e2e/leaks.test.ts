import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import { ABANDONED_AFTER_MS } from '../../shared/utils/harbour-office'
import type { HostLeakReport, SeaLeakRun, SeaLeakSummary } from '../../shared/types/leaks'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { setupApp } from './setup'
import { APEX, foundPort } from './harbour'
import { captainAt, hostOf, json, refusalOf, requestTicket, setCookies, signOn, voyage } from './sea'

const hosts = ['leaking.fyi', 'www.leaking.fyi', 'harbourmaster.leaking.fyi', ...seededPorts.map(port => hostOf(port.id)), 'isle.leaking.fyi']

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

function expectCleanDetails(report: HostLeakReport) {
  expect(statuses(report), JSON.stringify(report.checks.filter(check => check.status === 'fail'))).toEqual(clean())
  const cookie = report.checks.find(check => check.id === 'cookie')!
  const ledger = report.checks.find(check => check.id === 'ledger')!
  expect(report.checks.find(check => check.id === 'payload')?.detail).toContain('8 private canaries')
  if (report.port) {
    expect(cookie.detail).toContain('Sampled port hosts returned no captain (200)')
    expect(cookie.detail).toContain('Scope checks returned 404 on leaking.fyi, www.leaking.fyi and harbourmaster.leaking.fyi')
    for (const other of hosts.filter(other => other !== report.host))
      expect(cookie.detail).toContain(other)
    expect(ledger.detail).toContain(`The ledger for ${report.port} was empty.`)
  }
  else {
    const role = report.host === 'harbourmaster.leaking.fyi' ? 'the reserved operator' : 'the apex'
    expect(cookie.detail).toContain(role)
    expect(ledger.detail).toContain(role)
  }
}

describe('the leak report', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-leaks-main-'))
  const path = join(dir, 'ports.db')
  await setupApp({ runtimeConfig: { database: { path } } })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it.each(['leaking.fyi', 'harbourmaster.leaking.fyi', hostOf('coral'), hostOf('gull')])('passes on %s', async (host) => {
    const res = await fetchWithHost('/api/leaks', host)
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    const report = JSON.parse(res.body) as HostLeakReport
    expect(report.host).toBe(host)
    expectCleanDetails(report)
  })

  it('passes across the sea', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(true)
    expect(summary.outdated).toBe(false)
    expect(summary.latest?.hosts.map(report => report.host)).toEqual(hosts)
    for (const report of summary.latest!.hosts)
      expectCleanDetails(report)
    expect(summary.lastFailure).toBeNull()
  })

  it('shows the run on /leaks', async () => {
    const res = await fetchWithHost('/leaks', 'leaking.fyi', { accept: 'text/html' })
    expect(res.body).toContain('All isolation checks passed')
    for (const host of hosts)
      expect(res.body).toContain(`data-host="${host}"`)
  })

  it('omits a retired owner from later cookie samples during a sea-wide run', async () => {
    const port = await foundPort({ name: 'mistmoor' })
    const startedAt = Date.now()
    // Pause the first cross-host lookup after resolution, then close the port
    // before the next host draws its sample from the run's initial directory.
    await fetchWithHost('/__test/lookup/hold', APEX)
    const pending = fetchWithHost('/__test/tasks/leaks:check', APEX)
    try {
      await fetchWithHost('/__test/lookup/wait', APEX)
      const closed = await fetchWithHost('/api/dashboard', port.host, { cookie: port.cookie }, { method: 'DELETE' })
      expect(closed.status).toBe(200)
    }
    finally {
      await fetchWithHost('/__test/lookup/release', APEX)
    }
    expect(JSON.parse((await pending).body).result).toBe('passed')
    const { latest } = JSON.parse((await fetchWithHost('/api/leaks/sea', APEX)).body) as SeaLeakSummary
    expect(latest!.source).toBe('scheduled')
    expect(Date.parse(latest!.startedAt)).toBeGreaterThanOrEqual(startedAt - 1000)
    const sample = latest!.hosts.find(report => report.host === hostOf('gull'))!.checks.find(check => check.id === 'cookie')!
    expect(sample.status, sample.detail).toBe('pass')
    expect(sample.detail).not.toContain(port.host)
    expect(latest!.hosts.map(report => report.host)).not.toContain(port.host)
    expect(latest!.passed).toBe(true)
  })

  it.each(['closed', 'abandoned'])('moves only the visitor when a port with a probe signed on is %s', async (reason) => {
    const port = await foundPort()
    const coral = hostOf('coral')
    const visitor = await signOn(coral)
    const cookie = await voyage(visitor, 'coral', port.id)
    const db = new Database(path)
    try {
      const captains = db.prepare('SELECT id FROM captains ORDER BY id')
      const before = captains.all()
      await fetchWithHost('/__test/probe/hold', APEX)
      const pending = fetchWithHost('/api/leaks', port.host, { cookie })
      try {
        await fetchWithHost('/__test/probe/wait', APEX)
        expect(captains.all()).toHaveLength(before.length + 1)
        const expected = { moved: 1, movedTo: [{ port: 'coral', ships: 1 }] }
        if (reason === 'closed') {
          const closed = await fetchWithHost('/api/dashboard', port.host, { cookie: port.cookie }, { method: 'DELETE' })
          expect(JSON.parse(closed.body)).toMatchObject({ closed: port.id, ...expected })
        }
        else {
          db.prepare('UPDATE ports SET founded_at = founded_at - ? WHERE id = ?').run(ABANDONED_AFTER_MS + 1000, port.id)
          const task = await fetchWithHost('/__test/tasks/ports:abandon', APEX)
          expect(JSON.parse(task.body).result.abandoned).toMatchObject([{ port: port.id, ...expected }])
        }
        expect(captains.all()).toEqual(before)
      }
      finally {
        await fetchWithHost('/__test/probe/release', APEX)
      }
      const report = await pending
      expect(report.headers['set-cookie']).toBeUndefined()
      const { checks } = JSON.parse(report.body) as HostLeakReport
      expect(checks.find(check => check.id === 'cookie')).toMatchObject({
        status: 'fail', detail: expect.stringContaining('signing off answered 404'),
      })
      expect(captains.all()).toEqual(before)
      expect(await captainAt(coral, visitor)).toMatchObject({ port: 'coral' })
    }
    finally {
      db.close()
    }
  })
})

// Without the sea's secret, no captain can sign on, and the cookie check says
// so on every port rather than passing for want of a cookie.
describe('when the server has no secret', async () => {
  await setupApp({ runtimeConfig: { seaSecret: '' } })

  it('refuses sign-ons, tickets and docking while still showing the quay', async () => {
    const coral = hostOf('coral')
    const gull = hostOf('gull')
    const res = await fetchWithHost('/api/captain', coral, json, { method: 'POST', body: JSON.stringify({ name: 'Salty Gull' }) })
    expect(res.status).toBe(503)
    expect(setCookies(res)).toEqual([])
    expect((await requestTicket(coral, null, 'gull')).status).toBe(503)
    expect(refusalOf(await fetchWithHost('/dock?ticket=t1.a.b', gull)).reason).toBe('closed')
    expect((await fetchWithHost('/', coral)).status).toBe(200)
    expect(await captainAt(coral, '__Host-captain=v1.a.b')).toBeNull()
  })

  it('fails the cookie check on the ports, and passes it on the apex', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(false)
    const page = await fetchWithHost('/leaks', 'leaking.fyi', { accept: 'text/html' })
    expect(page.body).toContain('One or more isolation checks failed')
    expect(page.body).toContain('Signing on answered 503.')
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
    expect(again.outdated).toBe(false)
  })

  it.each([
    { passed: true, found: 'passed' },
    { passed: false, found: 'failed' },
  ])('warns that a run of this build that $found is out of date once the next is overdue, and keeps it', async ({ passed, found }) => {
    const latest = join(dir, 'latest')
    const read = async () => JSON.parse((await fetchWithHost('/api/leaks/sea', APEX)).body) as SeaLeakSummary
    await read()
    const run = JSON.parse(readFileSync(latest, 'utf8')) as SeaLeakRun
    const finishedAt = new Date(Date.now() - 20 * 60_000).toISOString()
    writeFileSync(latest, JSON.stringify({ ...run, passed, finishedAt }))

    expect(await read()).toMatchObject({ outdated: true, latest: { passed, finishedAt } })
    const page = await fetchWithHost('/leaks', APEX, { accept: 'text/html' })
    expect(page.body).toContain('These results are out of date')
    expect(page.body).toContain(`and ${found}. Scheduled checks may have stopped.`)
    expect(page.body).not.toContain('All isolation checks passed')
    // Reading the page must not replace the overdue run.
    expect(JSON.parse(readFileSync(latest, 'utf8')).finishedAt).toBe(finishedAt)
  })
})
