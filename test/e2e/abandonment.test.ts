import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import type { FoundingRequest, HarbourOfficeStatus } from '../../shared/types/harbour-office'
import type { HostLeakReport, SeaLeakSummary } from '../../shared/types/leaks'
import { ABANDONED_AFTER_MS, freeAnchorages, RETIRED_NAME_REST_MS } from '../../shared/utils/harbour-office'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { APEX, chartPorts, foundPort } from './harbour'
import { captainAt, hostOf, html, json, signOn, ticketFor, trade, voyage } from './sea'
import { setupApp } from './setup'

const HOUR_MS = 60 * 60 * 1000

/** What the `ports:abandon` task answers. */
interface AbandonResult {
  abandoned: { port: string, moved: number, movedTo: { port: string, ships: number }[], turnedBack: number, trades: number }[]
  forgotten: number
}

describe('abandoned ports', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-e2e-'))
  const path = join(dir, 'leaking.db')
  await setupApp({
    runtimeConfig: { database: { path } },
    // A route that runs a task now, in this suite's build only.
    nitro: {
      handlers: [{ route: '/__test/tasks/:name', handler: fileURLToPath(new URL('fixtures/run-task.ts', import.meta.url)) }],
    },
  })

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  /** Reads or changes the server's database file, as time passing would. */
  function onDisk<T>(statements: (db: Database.Database) => T): T {
    const db = new Database(path)
    try {
      return db.transaction(() => statements(db))()
    }
    finally {
      db.close()
    }
  }

  /** Moves a founded port's founding, and its trades, back by `ms`, as if that long had passed since. */
  function backdate(port: string, ms: number, options: { trades: boolean }) {
    onDisk((db) => {
      db.prepare('update ports set founded_at = founded_at - ? where id = ?').run(ms, port)
      if (options.trades)
        db.prepare('update trades set created_at = created_at - ? where port = ?').run(ms, port)
    })
  }

  async function runTask<T>(name: string): Promise<T> {
    const res = await fetchWithHost(`/__test/tasks/${name}`, APEX)
    expect(res.status).toBe(200)
    return (JSON.parse(res.body) as { result: T }).result
  }

  /** The storage keys a port's stock and rumours are kept under. */
  function storageKeysOf(port: string): string[] {
    return onDisk(db => db.prepare('select key from storage where key like ? or key like ?').pluck().all(`market:${port}:%`, `tavern:${port}:%`) as string[])
  }

  let idle: { id: string, host: string, cookie: string }
  let stale: { id: string, host: string, cookie: string }
  let busy: { id: string, host: string, cookie: string }

  it('removes the founded ports with no trade for 24 hours, by the real task, and moves their ships where their captains are known', async () => {
    idle = await foundPort()
    stale = await foundPort({ flag: '#6d28d9' })
    busy = await foundPort({ flag: '#b91c1c' })
    const nearest = (port: string) => {
      const row = onDisk(db => db.prepare('select chart_x as x, chart_y as y from ports where id = ?').get(port) as { x: number, y: number })
      return seededPorts.map(seeded => ({ id: seeded.id, distance: Math.hypot(seeded.public.chart.x - row.x, seeded.public.chart.y - row.y) }))
        .sort((a, b) => a.distance - b.distance)[0]!.id
    }
    const nearIdle = nearest(idle.id)
    const nearStale = nearest(stale.id)

    // At the idle port: a ship that sailed there from Gullhaven, and one whose captain signed on there.
    const atGullhaven = await signOn(hostOf('gullhaven'))
    await voyage(atGullhaven, 'gullhaven', idle.id)
    await signOn(idle.host)
    const signedOnThere = onDisk(db => db.prepare('select id from captains where port = ? and sailed_from is null').pluck().all(idle.id) as string[])
    expect(signedOnThere).toHaveLength(1)
    // And one bound there from Tidemoor, its voyage spent.
    const atTidemoor = await signOn(hostOf('tidemoor'))
    await ticketFor(hostOf('tidemoor'), atTidemoor, idle.id)
    expect((await captainAt(hostOf('tidemoor'), atTidemoor))!.voyages).toBe(1)

    // The stale port traded once, long ago; the busy one just now; Saltwick, a seeded port, long ago too.
    const trader = await signOn(stale.host)
    await trade(stale.host, trader, 'wool', 'buy', 2)
    const busyTrader = await signOn(busy.host)
    await trade(busy.host, busyTrader, 'wool', 'buy', 2)
    const atSaltwick = await signOn(hostOf('saltwick'))
    await trade(hostOf('saltwick'), atSaltwick, 'salt', 'buy', 2)
    // Every port's stock is kept, the idle one's too.
    await runTask('market:restock')
    expect(storageKeysOf(idle.id)).not.toEqual([])
    expect(storageKeysOf(stale.id)).not.toEqual([])

    // A day and an hour pass for all three ports and for Saltwick's trade; only the busy port traded since.
    backdate(idle.id, ABANDONED_AFTER_MS + HOUR_MS, { trades: true })
    backdate(stale.id, ABANDONED_AFTER_MS + HOUR_MS, { trades: true })
    backdate(busy.id, ABANDONED_AFTER_MS + HOUR_MS, { trades: false })
    onDisk(db => db.prepare('update trades set created_at = created_at - ? where port = ?').run(ABANDONED_AFTER_MS + HOUR_MS, 'saltwick'))
    // Cached before, so the chart must be dropped for it to change.
    expect((await fetchWithHost('/', APEX, html)).body).toContain(`data-chart-port="${idle.id}"`)

    const result = await runTask<AbandonResult>('ports:abandon')
    expect(result.forgotten).toBe(0)
    const near = nearIdle
    expect(result.abandoned).toEqual([
      {
        port: idle.id,
        moved: 2,
        movedTo: near === 'gullhaven'
          ? [{ port: 'gullhaven', ships: 2 }]
          : [{ port: 'gullhaven', ships: 1 }, { port: near, ships: 1 }].sort((a, b) => a.port.localeCompare(b.port)),
        turnedBack: 1,
        trades: 0,
      },
      { port: stale.id, moved: 1, movedTo: [{ port: nearStale, ships: 1 }], turnedBack: 0, trades: 1 },
    ])

    // Their hosts are uncharted waters, every route of them.
    for (const port of [idle, stale]) {
      const quay = await fetchWithHost('/', port.host, html)
      expect(quay.status).toBe(404)
      expect(quay.body).toContain('Uncharted waters')
      expect((await fetchWithHost('/api/dashboard', port.host, { cookie: port.cookie })).status).toBe(404)
    }
    // They are off the chart, in its data and in its cached page; the busy port and every seeded port stay.
    const sea = (await chartPorts()).map(port => port.id)
    expect(sea).toEqual([...seededPorts.map(port => port.id), busy.id])
    const chart = (await fetchWithHost('/', APEX, html)).body
    expect(chart).not.toContain(`data-chart-port="${idle.id}"`)
    expect(chart).toContain(`data-chart-port="${busy.id}"`)
    expect((await fetchWithHost('/', busy.host, html)).status).toBe(200)
    for (const port of seededPorts)
      expect((await fetchWithHost('/', hostOf(port.id), html)).status).toBe(200)

    // The ship that sailed in is back at Gullhaven, where its captain's cookie still finds it.
    expect(await captainAt(hostOf('gullhaven'), atGullhaven)).toMatchObject({ port: 'gullhaven', voyage: null })
    // The one that signed on there, at the nearest seeded port.
    expect(onDisk(db => db.prepare('select port from captains where id = ?').pluck().get(signedOnThere[0]))).toBe(near)
    // The one bound there is back where it left, its voyage unspent.
    expect(await captainAt(hostOf('tidemoor'), atTidemoor)).toMatchObject({ port: 'tidemoor', voyage: null, voyages: 0 })

    // Their ledger, stock and rumours are gone; the busy port keeps its own.
    expect(storageKeysOf(idle.id)).toEqual([])
    expect(storageKeysOf(stale.id)).toEqual([])
    expect(storageKeysOf(busy.id)).not.toEqual([])
    expect(onDisk(db => db.prepare('select count(*) from trades where port in (?, ?)').pluck().get(idle.id, stale.id))).toBe(0)
    expect(onDisk(db => db.prepare('select count(*) from trades where port = ?').pluck().get(busy.id))).toBe(1)

    // Their names rest, as abandoned.
    expect(onDisk(db => db.prepare('select name, reason from retired_port_names order by name').all()))
      .toEqual([idle.id, stale.id].sort().map(name => ({ name, reason: 'abandoned' })))

    // A second run finds nothing more to do.
    expect(await runTask<AbandonResult>('ports:abandon')).toEqual({ abandoned: [], forgotten: 0 })
  })

  it('leaves no leak behind', async () => {
    // A run across the sea, made now, and kept as the latest.
    expect(await runTask<string>('leaks:check')).toBe('passed')
    const { latest } = JSON.parse((await fetchWithHost('/api/leaks/sea', APEX)).body) as SeaLeakSummary
    expect(latest?.passed).toBe(true)
    expect(latest?.hosts.map(report => report.host)).not.toContain(idle.host)
    expect(latest?.hosts.map(report => report.host)).toContain(busy.host)

    const own = JSON.parse((await fetchWithHost('/api/leaks', busy.host)).body) as HostLeakReport
    expect(own.checks.every(check => check.status === 'pass')).toBe(true)
  })

  it('tells the harbour master when the port is abandoned, and starts the 24 hours again with each trade', async () => {
    const before = JSON.parse((await fetchWithHost('/api/dashboard', busy.host, { cookie: busy.cookie })).body) as { abandonedAt: string }
    const latest = onDisk(db => db.prepare('select max(created_at) from trades where port = ?').pluck().get(busy.id) as number)
    expect(Date.parse(before.abandonedAt)).toBe(latest + ABANDONED_AFTER_MS)
    const page = await fetchWithHost('/dashboard', busy.host, { ...html, cookie: busy.cookie })
    expect(page.body).toContain('data-testid="dashboard-abandoned-at"')
    expect(page.body).toContain(`${before.abandonedAt.slice(0, 10)} ${before.abandonedAt.slice(11, 16)} UTC`)
  })

  it('founds no port of an abandoned name while it rests, then founds one again that the old cookies are no use on', async () => {
    const office = async () => JSON.parse((await fetchWithHost('/api/harbour-office', APEX)).body) as HarbourOfficeStatus
    expect((await office()).retired).toEqual([idle.id, stale.id].sort())

    const sea = await chartPorts()
    const spot = freeAnchorages(
      sea.filter(port => !port.public.founded).map(port => port.public.chart),
      sea.filter(port => port.public.founded).map(port => port.public.chart),
    )[0]!
    const again: FoundingRequest = { name: idle.id, chart: spot, produces: ['tea', 'salt'], wants: ['iron', 'fish'], flag: '#047857', language: 'nl', fee: 2 }
    const refused = await fetchWithHost('/api/harbour-office', APEX, json, { method: 'POST', body: JSON.stringify(again) })
    expect(refused.status).toBe(409)
    expect((JSON.parse(refused.body) as { data?: { reason?: string } }).data?.reason).toBe('name-taken')

    // 30 days pass for the idle port's name: the task forgets it, and the office offers it again.
    onDisk(db => db.prepare('update retired_port_names set retired_at = retired_at - ? where name = ?').run(RETIRED_NAME_REST_MS, idle.id))
    expect(await runTask<AbandonResult>('ports:abandon')).toEqual({ abandoned: [], forgotten: 1 })
    expect((await office()).retired).toEqual([stale.id])

    // Cookies name the second they were issued in, so the new port is founded
    // a second later than the old one's cookie, as it would be 30 days later.
    await new Promise(resolve => setTimeout(resolve, 1000))
    const founded = await fetchWithHost('/api/harbour-office', APEX, json, { method: 'POST', body: JSON.stringify(again) })
    expect(founded.status).toBe(201)
    expect((await fetchWithHost('/', idle.host, html)).status).toBe(200)
    // The old port's harbour master is no harbour master of the new one, though
    // its cookie has not expired here (the 30 days passed for the name only).
    const dashboard = await fetchWithHost('/api/dashboard', idle.host, { cookie: idle.cookie })
    expect(dashboard.status).toBe(403)
    expect(JSON.parse((await fetchWithHost('/api/harbour-master', idle.host, { cookie: idle.cookie })).body)).toEqual({ harbourMaster: false })
  })
})
