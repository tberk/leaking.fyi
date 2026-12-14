import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import type { CaptainsResponse } from '../../shared/types/scores'
import { utcDay, utcDayAfter } from '../../shared/utils/captains'
import { fetchWithHost } from '../utils'
import { captainAt, hostOf, html, signOn, trade, voyage } from './sea'
import { setupApp } from './setup'

const saltwick = hostOf('saltwick')
const gullhaven = hostOf('gullhaven')
const DAY_MS = 24 * 60 * 60 * 1000

async function captainsTables(host = 'leaking.fyi'): Promise<CaptainsResponse> {
  const res = await fetchWithHost('/api/captains', host)
  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  return JSON.parse(res.body) as CaptainsResponse
}

describe('the day\'s score and the captains\' table', async () => {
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

  /** Runs SQL on the server's database file, as time passing would change it. */
  function travel(statements: (db: Database.Database) => void) {
    const db = new Database(path)
    try {
      db.transaction(() => statements(db))()
    }
    finally {
      db.close()
    }
  }

  it('ranks two captains who traded, keeps the scores over a rollover, and starts them fresh', async () => {
    const today = utcDay(new Date())

    // The trader buys salt where it is made and sells it where it is wanted.
    const traderAtSaltwick = await signOn(saltwick)
    await trade(saltwick, traderAtSaltwick, 'salt', 'buy', 10)
    const trader = await voyage(traderAtSaltwick, 'saltwick', 'gullhaven')
    await trade(gullhaven, trader, 'salt', 'sell', 10)
    // The drifter buys fish and sails, and sells nothing.
    const drifterAtSaltwick = await signOn(saltwick)
    await trade(saltwick, drifterAtSaltwick, 'fish', 'buy', 2)
    const drifter = await voyage(drifterAtSaltwick, 'saltwick', 'gullhaven')
    // A captain who only signs on is on no table.
    const idler = await signOn(saltwick)

    const traderToday = (await captainAt(gullhaven, trader))!
    const drifterToday = (await captainAt(gullhaven, drifter))!
    expect(traderToday.coins).toBeGreaterThan(100)
    expect(drifterToday.coins).toBeLessThan(100)

    const standings = await captainsTables()
    expect(standings.today).toMatchObject({
      day: today,
      captains: 2,
      entries: [
        { rank: 1, name: traderToday.name, coins: traderToday.coins },
        { rank: 2, name: drifterToday.name, coins: drifterToday.coins },
      ],
    })
    // Names and coins only: nothing of where the ships are or what they carry.
    expect(Object.keys(standings.today.entries[0]!).sort()).toEqual(['at', 'coins', 'name', 'rank'])
    expect(standings.yesterday).toEqual({ day: utcDayAfter(new Date(), -1), entries: [], captains: 0 })

    // Midnight passes: everything the database holds happened a day earlier,
    // and the idler has not been seen for a month.
    const yesterday = utcDayAfter(new Date(), -1)
    travel((db) => {
      db.prepare('update captains set day = ?, scored_at = scored_at - ?, last_seen_at = last_seen_at - ?, created_at = created_at - ?')
        .run(yesterday, DAY_MS, DAY_MS, DAY_MS)
      db.prepare('update trades set day = ?, created_at = created_at - ?').run(yesterday, DAY_MS)
      db.prepare('update captains set last_seen_at = ? where scored_at is null').run(Date.now() - 31 * DAY_MS)
    })

    // The trader is seen after midnight, before the rollover: their day turns then.
    expect(await captainAt(gullhaven, trader)).toMatchObject({ day: today, coins: 100, hold: {}, voyages: 0 })
    const rollover = await fetchWithHost('/__test/tasks/captains:rollover', 'leaking.fyi')
    expect(rollover.status).toBe(200)
    expect(JSON.parse(rollover.body)).toEqual({ result: { day: today, kept: 1, turned: 2, removed: 1, pruned: 0 } })

    const tables = await captainsTables()
    expect(tables.yesterday).toMatchObject({
      day: yesterday,
      captains: 2,
      entries: [
        { rank: 1, name: traderToday.name, coins: traderToday.coins },
        { rank: 2, name: drifterToday.name, coins: drifterToday.coins },
      ],
    })
    expect(tables.today).toEqual({ day: today, entries: [], captains: 0 })

    // Both start the day fresh, where their ships lie; the idler is gone.
    expect(await captainAt(gullhaven, drifter)).toMatchObject({ day: today, coins: 100, hold: {}, voyages: 0, port: 'gullhaven' })
    expect(await captainAt(gullhaven, trader)).toMatchObject({ day: today, coins: 100, hold: {}, voyages: 0, port: 'gullhaven' })
    expect(await captainAt(saltwick, idler)).toBeNull()

    // Sailing again puts a captain on today's table, and yesterday's stays as it was.
    await voyage(drifter, 'gullhaven', 'saltwick')
    const next = await captainsTables()
    expect(next.today.entries.map(entry => entry.name)).toEqual([drifterToday.name])
    expect(next.yesterday).toEqual(tables.yesterday)
  })

  it('shows the table on the apex only', async () => {
    const page = await fetchWithHost('/captains', 'leaking.fyi', html)
    expect(page.status).toBe(200)
    expect(page.body).toContain('Today&#39;s standings')
    expect(page.body).toContain('Yesterday&#39;s final table')
    expect((await fetchWithHost('/captains', 'www.leaking.fyi', html)).status).toBe(200)
    expect((await fetchWithHost('/captains', saltwick, html)).status).toBe(404)
    expect((await fetchWithHost('/api/captains', saltwick)).status).toBe(404)
  })
})
