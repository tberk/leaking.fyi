import { fileURLToPath } from 'node:url'
import { eq } from 'drizzle-orm'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SeaDatabase } from '../../server/database/open'
import { openDatabase } from '../../server/database/open'
import { captains, scores, trades } from '../../server/database/schema'
import { createCaptain, deleteCaptain, findCaptain, turnCaptainDay } from '../../server/utils/captains'
import { captainsTable, nextScoredAt, rollOver } from '../../server/utils/scores'
import { makeTrade, portLedger } from '../../server/utils/trades'
import { dockShip, setSail } from '../../server/utils/voyages'
import { TABLE_SIZE, utcDayAfter } from '../../shared/utils/captains'

const migrations = readMigrationFiles({
  migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
})

const now = new Date('2026-12-14T10:00:00.000Z')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)
const tomorrow = new Date('2026-12-15T00:30:00.000Z')

let db: SeaDatabase

beforeEach(() => {
  db = openDatabase(':memory:', migrations)
})

afterEach(() => {
  db.$client.close()
})

function signOn(name: string, at: Date = now) {
  return createCaptain(db, { name, port: 'coral', now: at }).id
}

function buy(captain: string, total: number, at: Date) {
  const result = makeTrade(db, portLedger(db, 'coral'), { captain, good: 'salt', side: 'buy', units: 1, total, now: at })
  expect(result.ok).toBe(true)
}

function sail(captain: string, at: Date) {
  const result = setSail(db, { captain, from: 'coral', to: 'gull', now: at })
  expect(result.ok).toBe(true)
  return result
}

const names = (day: string) => captainsTable(db, day).entries.map(entry => entry.name)

describe('nextScoredAt', () => {
  const before = later(-30)

  it('is now when the coins change', () => {
    expect(nextScoredAt({ coins: 100, scoredAt: before }, 90, now)).toBe(now)
  })

  it('keeps when the coins were reached, while they stay', () => {
    expect(nextScoredAt({ coins: 100, scoredAt: before }, 100, now)).toBe(before)
  })

  it('is now for the first voyage or trade of the day, coins changed or not', () => {
    expect(nextScoredAt({ coins: 100, scoredAt: null }, 100, now)).toBe(now)
  })
})

describe('sailing and trading put a captain on the table', () => {
  it('leaves a captain who only signed on off it', () => {
    signOn('Salty Gull')
    expect(captainsTable(db, '2026-12-14')).toEqual({ day: '2026-12-14', entries: [], captains: 0 })
  })

  it('puts a captain on it with their first voyage, with the coins they have', () => {
    const captain = signOn('Salty Gull')
    sail(captain, later(5))
    expect(captainsTable(db, '2026-12-14')).toEqual({
      day: '2026-12-14',
      entries: [{ rank: 1, name: 'Salty Gull', coins: 100, at: later(5).toISOString() }],
      captains: 1,
    })
  })

  it('moves the time with the harbour fee on docking', () => {
    const captain = signOn('Salty Gull')
    const { ticket } = sail(captain, later(5)) as { ticket: string }
    expect(dockShip(db, { captain, ticket, from: 'coral', to: 'gull', fee: 6, now: later(6) }).ok).toBe(true)
    expect(captainsTable(db, '2026-12-14').entries).toEqual([{ rank: 1, name: 'Salty Gull', coins: 94, at: later(6).toISOString() }])
  })

  it('keeps the time of a reissued ticket, which changes nothing', () => {
    const captain = signOn('Salty Gull')
    sail(captain, later(5))
    sail(captain, later(7))
    expect(findCaptain(db, captain)!.scoredAt).toEqual(later(5))
  })

  it('puts a captain on it with a trade', () => {
    const captain = signOn('Salty Gull')
    buy(captain, 8, later(3))
    expect(captainsTable(db, '2026-12-14').entries).toEqual([{ rank: 1, name: 'Salty Gull', coins: 92, at: later(3).toISOString() }])
  })
})

describe('captainsTable', () => {
  it('ranks by coins, ties going to whoever reached the amount first', () => {
    const gull = signOn('Salty Gull')
    const otter = signOn('Wily Otter')
    const walrus = signOn('Mossy Walrus')
    buy(gull, 10, later(10))
    buy(otter, 10, later(5))
    buy(walrus, 4, later(20))
    expect(captainsTable(db, '2026-12-14').entries.map(({ rank, name, coins }) => ({ rank, name, coins }))).toEqual([
      { rank: 1, name: 'Mossy Walrus', coins: 96 },
      { rank: 2, name: 'Wily Otter', coins: 90 },
      { rank: 3, name: 'Salty Gull', coins: 90 },
    ])
  })

  it(`lists the top ${TABLE_SIZE}, and counts every captain who sailed or traded`, () => {
    for (let i = 0; i < TABLE_SIZE + 5; i++)
      buy(signOn(`Captain ${i}`), i, later(i))
    const table = captainsTable(db, '2026-12-14')
    expect(table.captains).toBe(TABLE_SIZE + 5)
    expect(table.entries).toHaveLength(TABLE_SIZE)
    expect(table.entries[0]).toMatchObject({ rank: 1, name: 'Captain 0', coins: 100 })
    expect(table.entries.at(-1)).toMatchObject({ rank: TABLE_SIZE, name: `Captain ${TABLE_SIZE - 1}` })
  })

  it('lists only the captains of that day', () => {
    buy(signOn('Salty Gull'), 10, later(1))
    expect(captainsTable(db, '2026-12-13').entries).toEqual([])
    expect(captainsTable(db, '2026-12-15').entries).toEqual([])
  })

  it('reads a day from kept scores and from captains still on it alike', () => {
    const gull = signOn('Salty Gull')
    const otter = signOn('Wily Otter')
    buy(gull, 10, later(1))
    buy(otter, 20, later(2))
    // The gull is seen after midnight, and its score kept; the otter is not seen.
    turnCaptainDay(db, findCaptain(db, gull)!, tomorrow)
    expect(names('2026-12-14')).toEqual(['Salty Gull', 'Wily Otter'])
    expect(captainsTable(db, '2026-12-14').captains).toBe(2)
    expect(captainsTable(db, '2026-12-15').entries).toEqual([])
  })
})

describe('turnCaptainDay', () => {
  it('keeps the score of the day that ended, then starts the captain fresh and off the table', () => {
    const captain = signOn('Salty Gull')
    buy(captain, 12, later(1))
    const turned = turnCaptainDay(db, findCaptain(db, captain)!, tomorrow)
    expect(turned).toMatchObject({ day: '2026-12-15', coins: 100, hold: {}, voyages: 0, scoredAt: null })
    expect(db.select().from(scores).all()).toEqual([
      { day: '2026-12-14', captainId: captain, name: 'Salty Gull', coins: 88, scoredAt: later(1) },
    ])
  })

  it('keeps no score for a day the captain neither sailed nor traded', () => {
    const captain = signOn('Salty Gull')
    turnCaptainDay(db, findCaptain(db, captain)!, tomorrow)
    expect(db.select().from(scores).all()).toEqual([])
  })
})

describe('rollOver', () => {
  it('keeps the scores of captains not seen since midnight and starts everyone\'s day', () => {
    const gull = signOn('Salty Gull')
    const otter = signOn('Wily Otter')
    const idle = signOn('Mossy Walrus')
    buy(gull, 10, later(1))
    buy(otter, 20, later(2))
    turnCaptainDay(db, findCaptain(db, otter)!, tomorrow)

    expect(rollOver(db, tomorrow)).toEqual({ day: '2026-12-15', kept: 1, turned: 2, removed: 0, pruned: 0, prunedTrades: 0 })
    for (const id of [gull, otter, idle])
      expect(findCaptain(db, id)).toMatchObject({ day: '2026-12-15', coins: 100, hold: {}, voyages: 0, scoredAt: null })
    expect(db.select({ captainId: scores.captainId, coins: scores.coins }).from(scores).orderBy(scores.coins).all()).toEqual([
      { captainId: otter, coins: 80 },
      { captainId: gull, coins: 90 },
    ])
    expect(names('2026-12-14')).toEqual(['Salty Gull', 'Wily Otter'])
    expect(names('2026-12-15')).toEqual([])
  })

  it('keeps the ship where it lies', () => {
    const captain = signOn('Salty Gull')
    sail(captain, later(1))
    rollOver(db, tomorrow)
    expect(findCaptain(db, captain)).toMatchObject({ port: null, departedFrom: 'coral', boundFor: 'gull', voyages: 0 })
  })

  it('changes nothing when run again on the same day', () => {
    buy(signOn('Salty Gull'), 10, later(1))
    rollOver(db, tomorrow)
    expect(rollOver(db, new Date(tomorrow.getTime() + 60 * 60_000))).toEqual({ day: '2026-12-15', kept: 0, turned: 0, removed: 0, pruned: 0, prunedTrades: 0 })
    expect(names('2026-12-14')).toEqual(['Salty Gull'])
  })

  it('removes captains unseen for 30 days, and scores as old', () => {
    const longAgo = new Date('2026-11-01T12:00:00.000Z')
    const idle = signOn('Mossy Walrus', longAgo)
    buy(idle, 10, longAgo)
    const active = signOn('Salty Gull')
    db.insert(scores).values({ day: '2026-11-10', captainId: active, name: 'Salty Gull', coins: 120, scoredAt: longAgo }).run()

    expect(rollOver(db, tomorrow)).toMatchObject({ kept: 1, removed: 1, pruned: 1 })
    expect(findCaptain(db, idle)).toBeUndefined()
    expect(findCaptain(db, active)).toBeDefined()
    // The idle captain's last score went with them; the other's is past keeping.
    expect(db.select().from(scores).all()).toEqual([])
  })

  it('keeps scores younger than 30 days', () => {
    const captain = signOn('Salty Gull')
    const day = utcDayAfter(tomorrow, -29)
    db.insert(scores).values({ day, captainId: captain, name: 'Salty Gull', coins: 120, scoredAt: now }).run()
    rollOver(db, tomorrow)
    expect(db.select({ day: scores.day }).from(scores).all()).toEqual([{ day }])
  })

  it('removes trades older than 30 days from every ledger, and keeps the captains who made them', () => {
    const captain = signOn('Salty Gull')
    const ports = ['coral', 'p-founded']
    for (const port of ports) {
      for (const age of [31, 30, 0]) {
        const createdAt = new Date(tomorrow.getTime() - age * 24 * 60 * 60_000)
        portLedger(db, port).record(db, { captainId: captain, day: utcDayAfter(tomorrow, -age), good: 'salt', side: 'buy', units: 1, total: 5, createdAt })
      }
    }

    expect(rollOver(db, tomorrow)).toMatchObject({ removed: 0, prunedTrades: 2 })
    for (const port of ports)
      expect(portLedger(db, port).recent().map(trade => trade.day)).toEqual([utcDayAfter(tomorrow, 0), utcDayAfter(tomorrow, -30)])
    expect(db.select().from(trades).all().every(trade => trade.captainId === captain)).toBe(true)
    expect(rollOver(db, tomorrow).prunedTrades).toBe(0)
  })
})

describe('leaving the sea', () => {
  it('takes the captain\'s scores along', () => {
    const captain = signOn('Salty Gull')
    buy(captain, 10, later(1))
    rollOver(db, tomorrow)
    expect(deleteCaptain(db, captain)).toBe(true)
    expect(db.select().from(scores).where(eq(scores.captainId, captain)).all()).toEqual([])
    expect(db.select().from(captains).all()).toEqual([])
  })
})
