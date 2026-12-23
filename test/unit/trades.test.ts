import { fileURLToPath } from 'node:url'
import { eq } from 'drizzle-orm'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SeaDatabase, SeaQueries } from '../../server/database/open'
import { openDatabase } from '../../server/database/open'
import { storage } from '../../server/database/schema'
import { writeStorageRow } from '../../server/database/storage'
import { createCaptain, deleteCaptain, findCaptain } from '../../server/utils/captains'
import { withStockLock } from '../../server/utils/stock-lock'
import { makeTrade, portLedger, toLedgerEntry } from '../../server/utils/trades'
import { dockShip, setSail } from '../../server/utils/voyages'
import { closedMarketView } from '../../shared/utils/market'

const migrations = readMigrationFiles({
  migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
})

const now = new Date('2026-12-14T10:00:00.000Z')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)

let db: SeaDatabase
let captain: string

beforeEach(() => {
  db = openDatabase(':memory:', migrations)
  captain = createCaptain(db, { name: 'Salty Gull', port: 'coral', now }).id
})

afterEach(() => {
  db.$client.close()
})

function trade(port: string, options: { side?: 'buy' | 'sell', good?: 'salt' | 'tea', units?: number, total?: number, at?: Date } = {}) {
  return makeTrade(db, portLedger(db, port), {
    captain,
    good: options.good ?? 'salt',
    side: options.side ?? 'buy',
    units: options.units ?? 5,
    total: options.total ?? 25,
    now: options.at ?? now,
  })
}

describe('makeTrade', () => {
  it('buys: takes the coins, fills the hold and writes the trade in this port\'s ledger', () => {
    const result = trade('coral')
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    expect(result.row).toMatchObject({ coins: 75, hold: { salt: 5 } })
    expect(toLedgerEntry(result.trade)).toEqual({
      id: result.trade.id,
      port: 'coral',
      good: 'salt',
      side: 'buy',
      units: 5,
      total: 25,
      at: now.toISOString(),
    })
    expect(result.trade).toMatchObject({ captainId: captain, day: '2026-12-14' })
  })

  it('sells: pays the coins, empties the hold, and leaves out a good no longer carried', () => {
    trade('coral')
    expect(trade('coral', { side: 'sell', units: 2, total: 8 })).toMatchObject({ ok: true, row: { coins: 83, hold: { salt: 3 } } })
    const result = trade('coral', { side: 'sell', units: 3, total: 12 })
    expect(result).toMatchObject({ ok: true, row: { coins: 95 } })
    expect(result.ok && result.row.hold).toEqual({})
  })

  it('refuses a captain short of coins, a full hold and goods not aboard, and changes nothing', () => {
    expect(trade('coral', { total: 101 })).toMatchObject({ ok: false, reason: 'coins' })
    expect(trade('coral', { units: 18, total: 90 })).toMatchObject({ ok: true })
    expect(trade('coral', { units: 3, total: 3 })).toMatchObject({ ok: false, reason: 'hold' })
    expect(trade('coral', { side: 'sell', good: 'tea', units: 1, total: 20 })).toMatchObject({ ok: false, reason: 'aboard' })
    expect(trade('coral', { side: 'sell', units: 19, total: 50 })).toMatchObject({ ok: false, reason: 'aboard' })
    expect(findCaptain(db, captain)).toMatchObject({ coins: 10, hold: { salt: 18 } })
    expect(portLedger(db, 'coral').recent()).toHaveLength(1)
  })

  it('trades only with a ship docked at the ledger\'s port', () => {
    expect(trade('gull')).toMatchObject({ ok: false, reason: 'elsewhere' })
    const sailed = setSail(db, { captain, from: 'coral', to: 'gull', now })
    expect(trade('coral')).toMatchObject({ ok: false, reason: 'at-sea' })
    expect(trade('gull')).toMatchObject({ ok: false, reason: 'at-sea' })
    expect(sailed.ok && dockShip(db, { captain, ticket: sailed.ticket, from: 'coral', to: 'gull', fee: 0, now })).toMatchObject({ ok: true })
    expect(trade('gull')).toMatchObject({ ok: true })
    expect(trade('coral')).toMatchObject({ ok: false, reason: 'elsewhere' })
  })

  it('refuses a captain who left the sea', () => {
    deleteCaptain(db, captain)
    expect(trade('coral')).toEqual({ ok: false, reason: 'no-captain' })
  })

  it('trades with the coins and the hold of a new day after midnight UTC', () => {
    trade('coral')
    const result = trade('coral', { units: 1, total: 5, at: new Date('2026-12-15T00:01:00.000Z') })
    expect(result).toMatchObject({ ok: true, row: { day: '2026-12-15', coins: 95, hold: { salt: 1 } }, trade: { day: '2026-12-15' } })
  })
})

describe('makeTrade, with the move of the stock', () => {
  const key = 'market:coral:stock:2026-12-14'
  const stockRow = () => db.select().from(storage).where(eq(storage.key, key)).get()
  const moveStock = (fish: number) => (tx: SeaQueries) => writeStorageRow(tx, key, JSON.stringify({ fish }))

  it('writes the trade and the move of the stock together', () => {
    expect(makeTrade(db, portLedger(db, 'coral'), { captain, good: 'salt', side: 'buy', units: 5, total: 25, now, alongside: moveStock(75) }))
      .toMatchObject({ ok: true, row: { coins: 75 } })
    expect(portLedger(db, 'coral').recent()).toHaveLength(1)
    expect(stockRow()?.value).toBe('{"fish":75}')
  })

  it('keeps neither when it fails between the trade and the move of the stock', () => {
    const failing = () => {
      throw new Error('the server stops')
    }
    expect(() => makeTrade(db, portLedger(db, 'coral'), { captain, good: 'salt', side: 'buy', units: 5, total: 25, now, alongside: failing }))
      .toThrow('the server stops')
    expect(portLedger(db, 'coral').recent()).toEqual([])
    expect(stockRow()).toBeUndefined()
    expect(findCaptain(db, captain)).toMatchObject({ coins: 100, hold: {} })
  })

  it('keeps neither when it fails after moving the stock', () => {
    const failing = (tx: SeaQueries) => {
      moveStock(75)(tx)
      throw new Error('the server stops')
    }
    expect(() => makeTrade(db, portLedger(db, 'coral'), { captain, good: 'salt', side: 'buy', units: 5, total: 25, now, alongside: failing }))
      .toThrow('the server stops')
    expect(portLedger(db, 'coral').recent()).toEqual([])
    expect(stockRow()).toBeUndefined()
    expect(findCaptain(db, captain)).toMatchObject({ coins: 100, hold: {} })
  })

  it('moves no stock for a trade it refuses', () => {
    let moved = false
    expect(makeTrade(db, portLedger(db, 'coral'), { captain, good: 'salt', side: 'buy', units: 5, total: 101, now, alongside: () => {
      moved = true
    } })).toMatchObject({ ok: false, reason: 'coins' })
    expect(moved).toBe(false)
  })
})

describe('portLedger', () => {
  it('reads this port\'s trades only, newest first', () => {
    trade('coral', { units: 1, total: 5 })
    trade('coral', { units: 2, total: 10, at: later(1) })
    const sailed = setSail(db, { captain, from: 'coral', to: 'gull', now: later(2) })
    if (sailed.ok)
      dockShip(db, { captain, ticket: sailed.ticket, from: 'coral', to: 'gull', fee: 0, now: later(2) })
    trade('gull', { side: 'sell', units: 3, total: 30, at: later(3) })

    expect(portLedger(db, 'coral').recent().map(row => [row.port, row.units])).toEqual([['coral', 2], ['coral', 1]])
    expect(portLedger(db, 'gull').recent().map(row => [row.port, row.units])).toEqual([['gull', 3]])
    expect(portLedger(db, 'reef').recent()).toEqual([])
    expect(portLedger(db, 'coral').recent(1)).toHaveLength(1)
  })

  it('writes a trade for its own port, whatever the caller passes', () => {
    const ledger = portLedger(db, 'reef')
    const row = ledger.record(db, { captainId: null, day: '2026-12-14', good: 'tea', side: 'buy', units: 1, total: 9, createdAt: now, ...{ port: 'coral' } })
    expect(row.port).toBe('reef')
  })

  it('keeps the trades of a captain who left the sea, without the captain', () => {
    trade('coral')
    deleteCaptain(db, captain)
    expect(portLedger(db, 'coral').recent()).toMatchObject([{ captainId: null, units: 5 }])
  })
})

describe('withStockLock', () => {
  it('runs the work on one port one after another, and other ports alongside', async () => {
    const steps: string[] = []
    const work = (name: string, wait: number) => async () => {
      steps.push(`${name} start`)
      await new Promise(resolve => setTimeout(resolve, wait))
      steps.push(`${name} end`)
      return name
    }
    const results = await Promise.all([
      withStockLock('coral', work('a', 20)),
      withStockLock('coral', work('b', 1)),
      withStockLock('gull', work('c', 1)),
    ])
    expect(results).toEqual(['a', 'b', 'c'])
    expect(steps.indexOf('b start')).toBeGreaterThan(steps.indexOf('a end'))
    expect(steps.indexOf('c end')).toBeLessThan(steps.indexOf('a end'))
  })

  it('goes on with the next work when one fails', async () => {
    const failed = withStockLock('coral', async () => {
      throw new Error('storage down')
    })
    const next = withStockLock('coral', async () => 'next')
    await expect(failed).rejects.toThrow('storage down')
    await expect(next).resolves.toBe('next')
  })
})

describe('closedMarketView', () => {
  it('reads why the market is closed from its refusal', () => {
    expect(closedMarketView(401, undefined)).toEqual({ open: false, reason: 'no-captain' })
    expect(closedMarketView(403, { market: 'at-sea' })).toEqual({ open: false, reason: 'at-sea' })
    expect(closedMarketView(403, { market: 'elsewhere', port: 'gull' })).toEqual({ open: false, reason: 'elsewhere', port: 'gull' })
    expect(closedMarketView(403, '{"market":"elsewhere","port":"reef"}')).toEqual({ open: false, reason: 'elsewhere', port: 'reef' })
  })

  it('takes any other error for what it is', () => {
    expect(closedMarketView(403, { market: 'flooded' })).toBeNull()
    expect(closedMarketView(403, 'not json')).toBeNull()
    expect(closedMarketView(404, { market: 'at-sea' })).toBeNull()
    expect(closedMarketView(503, null)).toBeNull()
  })
})
