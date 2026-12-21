import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import type { SeaLeakRun } from '../../shared/types/leaks'
import { fetchWithHost } from '../utils'
import { APEX } from './harbour'
import { captainAt, hostOf, signOn } from './sea'
import { setupApp } from './setup'

describe('reading the ship’s log', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-log-'))
  const path = join(dir, 'ports.db')
  const marker = join(dir, 'jobs-enabled')
  const reports = join(dir, 'reports')
  const latest = join(reports, 'latest')
  const host = hostOf('saltwick')
  await setupApp({ runtimeConfig: { database: { path }, jobsEnableFile: marker, leakRuns: { dir: reports } } })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  async function read(address: string) {
    const res = await fetchWithHost('/api/leaks/latest', address)
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.headers['set-cookie']).toBeUndefined()
    return JSON.parse(res.body)
  }

  it('creates a temporary captain only for explicit live checks and leaves the visitor signed on', async () => {
    const cookie = await signOn(host)
    const visitor = await captainAt(host, cookie)
    const db = new Database(path)
    try {
      // Count inserts even when the probe removes its own captain before returning.
      db.exec(`
        CREATE TABLE sign_ons (id TEXT);
        CREATE TRIGGER record_sign_on AFTER INSERT ON captains
          BEGIN INSERT INTO sign_ons VALUES (new.id); END;
      `)
      const created = db.prepare('SELECT id FROM sign_ons')
      for (let i = 0; i < 2; i++)
        expect(await read(host)).toEqual({ status: 'missing' })
      expect(created.all()).toEqual([])
      expect(existsSync(latest)).toBe(false)

      const live = await fetchWithHost('/api/leaks', host, { cookie, authorization: 'Bearer visitor' })
      expect(JSON.parse(live.body).checks).toEqual(Array(6).fill(expect.objectContaining({ status: 'pass' })))
      expect(live.headers['set-cookie']).toBeUndefined()
      expect(created.all()).toHaveLength(1)
      expect(db.prepare('SELECT id FROM captains JOIN sign_ons USING (id)').all()).toEqual([])
      expect(await captainAt(host, cookie)).toEqual(visitor)
      expect(await read(host)).toEqual({ status: 'missing' })
      expect(existsSync(latest)).toBe(false)
    }
    finally {
      db.close()
    }
  })

  it('limits live work across hosts without blocking stored reports or other clients', async () => {
    const headers = { 'cf-connecting-ip': '2001:db8:42::1' }
    for (let i = 0; i < 6; i++)
      expect((await fetchWithHost('/api/leaks', APEX, headers)).status).toBe(200)
    const limited = await fetchWithHost('/api/leaks', host, { 'cf-connecting-ip': '2001:db8:42::2' })
    expect(limited.status).toBe(429)
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0)
    expect(limited.headers['cache-control']).toMatch(/no-store|no-cache/)
    expect((await fetchWithHost('/api/leaks/latest', host, headers)).status).toBe(200)
    expect((await fetchWithHost('/api/leaks', host, { 'cf-connecting-ip': '192.0.2.1' })).status).toBe(200)
  })

  it('selects one scheduled report by host and owner and withholds obsolete diagnostics', async () => {
    writeFileSync(marker, '')
    const task = await fetchWithHost('/__test/tasks/leaks:check', APEX)
    rmSync(marker)
    expect(JSON.parse(task.body).result).toBe('passed')
    const run = JSON.parse(readFileSync(latest, 'utf8')) as SeaLeakRun
    for (const address of [APEX, 'www.leaking.fyi', 'harbourmaster.leaking.fyi', host, hostOf('farisle'), 'farisle.leaking.fyi']) {
      const report = run.hosts.find(entry => entry.host === address)!
      expect(report.checks).toHaveLength(6)
      expect(await read(address)).toEqual({ status: 'current', source: 'scheduled', report })
    }
    expect((await fetchWithHost('/api/leaks/latest', 'missing.leaking.fyi')).status).toBe(404)

    const report = run.hosts.find(entry => entry.host === host)!
    const kept = (hosts: SeaLeakRun['hosts']) => writeFileSync(latest, JSON.stringify({ ...run, hosts }))
    kept([])
    expect(await read(host)).toEqual({ status: 'missing' })
    kept([{ ...report, port: 'retired-owner' }])
    expect(await read(host)).toEqual({ status: 'previous-owner' })
    const checkedAt = new Date(Date.now() - 20 * 60_000).toISOString()
    kept([{ ...report, checkedAt }])
    expect(await read(host)).toEqual({ status: 'outdated', checkedAt })
    writeFileSync(latest, JSON.stringify({ ...run, build: 'previous-build' }))
    expect(await read(host)).toEqual({ status: 'outdated', checkedAt: run.finishedAt })
    expect(JSON.parse(readFileSync(latest, 'utf8')).build).toBe('previous-build')
  })
})
