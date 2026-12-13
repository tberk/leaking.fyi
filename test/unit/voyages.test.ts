import { fileURLToPath } from 'node:url'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SeaDatabase } from '../../server/database/open'
import { openDatabase } from '../../server/database/open'
import { createCaptain, findCaptain, toCaptain, turnCaptainDay } from '../../server/utils/captains'
import { dockShip, setSail } from '../../server/utils/voyages'

const migrations = readMigrationFiles({
  migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
})

const now = new Date('2026-12-13T10:00:00.000Z')
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000)

let db: SeaDatabase
let captain: string

beforeEach(() => {
  db = openDatabase(':memory:', migrations)
  captain = createCaptain(db, { name: 'Salty Gull', port: 'saltwick', now }).id
})

afterEach(() => {
  db.$client.close()
})

function sail(from: string, to: string, at = now) {
  return setSail(db, { captain, from, to, now: at })
}

function dockWith(ticket: string, from: string, to: string, fee = 6, at = now) {
  return dockShip(db, { captain, ticket, from, to, fee, now: at })
}

function voyage(from: string, to: string, at = now) {
  const result = sail(from, to, at)
  if (!result.ok)
    throw new Error(`Could not sail: ${result.reason}`)
  const docked = dockWith(result.ticket, from, to, 6, at)
  if (!docked.ok)
    throw new Error(`Could not dock: ${docked.reason}`)
  return docked
}

describe('setSail', () => {
  it('puts the ship at sea, counts the voyage and keeps the ticket', () => {
    const result = sail('saltwick', 'gullhaven')
    expect(result).toMatchObject({ ok: true, reissued: false })
    if (!result.ok)
      return
    expect(result.ticket).toMatch(/^[\da-f-]{36}$/)
    const row = findCaptain(db, captain)!
    expect(row).toMatchObject({ port: null, departedFrom: 'saltwick', boundFor: 'gullhaven', ticket: result.ticket, voyages: 1 })
    expect(toCaptain(row)).toMatchObject({ port: null, voyage: { from: 'saltwick', to: 'gullhaven' }, voyages: 1 })
  })

  it('refuses a ship that lies at another port', () => {
    expect(sail('gullhaven', 'tidemoor')).toMatchObject({ ok: false, reason: 'elsewhere' })
    expect(findCaptain(db, captain)).toMatchObject({ port: 'saltwick', voyages: 0, ticket: null })
  })

  it('refuses a second voyage while the ship is at sea, from either end', () => {
    sail('saltwick', 'gullhaven')
    expect(sail('saltwick', 'tidemoor')).toMatchObject({ ok: false, reason: 'at-sea' })
    expect(sail('gullhaven', 'saltwick')).toMatchObject({ ok: false, reason: 'at-sea' })
    expect(sail('tidemoor', 'gullhaven')).toMatchObject({ ok: false, reason: 'at-sea' })
    expect(findCaptain(db, captain)).toMatchObject({ boundFor: 'gullhaven', voyages: 1 })
  })

  it('issues a new ticket for the voyage under way without counting another, and the old one stops docking', () => {
    const first = sail('saltwick', 'gullhaven')
    const second = sail('saltwick', 'gullhaven', later(2))
    expect(second).toMatchObject({ ok: true, reissued: true })
    if (!first.ok || !second.ok)
      return
    expect(second.ticket).not.toBe(first.ticket)
    expect(findCaptain(db, captain)).toMatchObject({ ticket: second.ticket, voyages: 1 })
    expect(dockWith(first.ticket, 'saltwick', 'gullhaven')).toEqual({ ok: false, reason: 'used' })
    expect(dockWith(second.ticket, 'saltwick', 'gullhaven').ok).toBe(true)
  })

  it('refuses the 13th voyage of a day', () => {
    for (let i = 0; i < 12; i++)
      voyage(i % 2 ? 'gullhaven' : 'saltwick', i % 2 ? 'saltwick' : 'gullhaven')
    expect(findCaptain(db, captain)).toMatchObject({ port: 'saltwick', voyages: 12 })
    expect(sail('saltwick', 'gullhaven')).toMatchObject({ ok: false, reason: 'no-voyages' })
    expect(findCaptain(db, captain)).toMatchObject({ port: 'saltwick', voyages: 12, ticket: null })
  })

  it('gives every voyage back at midnight UTC', () => {
    for (let i = 0; i < 12; i++)
      voyage(i % 2 ? 'gullhaven' : 'saltwick', i % 2 ? 'saltwick' : 'gullhaven')
    const midnight = new Date('2026-12-14T00:00:00.000Z')
    expect(sail('saltwick', 'gullhaven', new Date(midnight.getTime() - 1))).toMatchObject({ ok: false, reason: 'no-voyages' })
    expect(sail('saltwick', 'gullhaven', midnight)).toMatchObject({ ok: true, reissued: false })
    expect(findCaptain(db, captain)).toMatchObject({ day: '2026-12-14', voyages: 1, coins: 100 })
  })

  it('refuses a captain who no longer exists', () => {
    expect(setSail(db, { captain: 'nobody', from: 'saltwick', to: 'gullhaven', now })).toEqual({ ok: false, reason: 'no-captain' })
  })
})

describe('dockShip', () => {
  it('docks the ship, charges the fee and clears the voyage', () => {
    const result = sail('saltwick', 'gullhaven')
    if (!result.ok)
      throw new Error(result.reason)
    const docked = dockWith(result.ticket, 'saltwick', 'gullhaven', 6, later(1))
    expect(docked).toMatchObject({ ok: true, fee: 6 })
    expect(findCaptain(db, captain)).toMatchObject({
      port: 'gullhaven',
      departedFrom: null,
      boundFor: null,
      ticket: null,
      coins: 94,
      voyages: 1,
      lastSeenAt: later(1),
    })
  })

  it('docks a ticket once', () => {
    const result = sail('saltwick', 'gullhaven')
    if (!result.ok)
      throw new Error(result.reason)
    expect(dockWith(result.ticket, 'saltwick', 'gullhaven').ok).toBe(true)
    expect(dockWith(result.ticket, 'saltwick', 'gullhaven')).toEqual({ ok: false, reason: 'used' })
    expect(findCaptain(db, captain)).toMatchObject({ port: 'gullhaven', coins: 94 })
  })

  it('refuses a ticket for another voyage than the one under way', () => {
    const result = sail('saltwick', 'gullhaven')
    if (!result.ok)
      throw new Error(result.reason)
    expect(dockWith(result.ticket, 'saltwick', 'tidemoor')).toEqual({ ok: false, reason: 'used' })
    expect(dockWith(result.ticket, 'tidemoor', 'gullhaven')).toEqual({ ok: false, reason: 'used' })
    expect(dockWith('another-ticket', 'saltwick', 'gullhaven')).toEqual({ ok: false, reason: 'used' })
    expect(findCaptain(db, captain)).toMatchObject({ port: null, boundFor: 'gullhaven' })
  })

  it('refuses any ticket while the ship is docked', () => {
    expect(dockWith('a-ticket', 'saltwick', 'gullhaven')).toEqual({ ok: false, reason: 'used' })
  })

  it('takes what a captain has when they cannot pay the whole fee', () => {
    const result = sail('saltwick', 'gullhaven')
    if (!result.ok)
      throw new Error(result.reason)
    db.$client.prepare('update captains set coins = 4 where id = ?').run(captain)
    expect(dockWith(result.ticket, 'saltwick', 'gullhaven', 6)).toMatchObject({ ok: true, fee: 4 })
    expect(findCaptain(db, captain)).toMatchObject({ port: 'gullhaven', coins: 0 })
  })

  it('starts the new day before charging a ship that docks after midnight', () => {
    const result = sail('saltwick', 'gullhaven', new Date('2026-12-13T23:59:30.000Z'))
    if (!result.ok)
      throw new Error(result.reason)
    db.$client.prepare('update captains set coins = 50 where id = ?').run(captain)
    expect(dockWith(result.ticket, 'saltwick', 'gullhaven', 6, new Date('2026-12-14T00:00:10.000Z')).ok).toBe(true)
    expect(findCaptain(db, captain)).toMatchObject({ day: '2026-12-14', port: 'gullhaven', coins: 94, voyages: 0 })
  })

  it('refuses a ticket of a captain who has left the sea', () => {
    expect(dockShip(db, { captain: 'nobody', ticket: 't', from: 'saltwick', to: 'gullhaven', fee: 6, now })).toEqual({ ok: false, reason: 'no-captain' })
  })
})

describe('turnCaptainDay', () => {
  it('leaves a captain of today as they are', () => {
    const row = findCaptain(db, captain)!
    expect(turnCaptainDay(db, row, later(60))).toBe(row)
  })

  it('starts a new day with the day\'s coins, an empty hold and every voyage, where the ship is', () => {
    voyage('saltwick', 'gullhaven')
    db.$client.prepare('update captains set hold = ? where id = ?').run(JSON.stringify({ salt: 3 }), captain)
    const turned = turnCaptainDay(db, findCaptain(db, captain)!, new Date('2026-12-14T00:00:00.000Z'))
    expect(turned).toMatchObject({ day: '2026-12-14', coins: 100, hold: {}, voyages: 0, port: 'gullhaven' })
    expect(findCaptain(db, captain)).toEqual(turned)
  })
})
