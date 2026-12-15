import { fileURLToPath } from 'node:url'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import type { SeaDatabase } from '../../server/database/open'
import { openDatabase } from '../../server/database/open'
import { eq } from 'drizzle-orm'
import { captains, trades } from '../../server/database/schema'
import { createCaptain, findCaptain } from '../../server/utils/captains'
import {
  countFoundedPorts,
  findFoundedPort,
  foundPort,
  isRetiredPortName,
  listFoundedPortRows,
  listRetiredPortNames,
  nearestSeededPort,
  removeFoundedPort,
  takeFoundingTicket,
  toFoundedTenant,
  updatePortSettings,
} from '../../server/utils/founded-ports'
import { portLedger } from '../../server/utils/trades'
import { dockShip, setSail } from '../../server/utils/voyages'
import type { FoundingRequest } from '../../shared/types/harbour-office'
import { anchorages, FOUNDED_PORTS_LIMIT } from '../../shared/utils/harbour-office'
import { PORT_NAME_HEADS, PORT_NAME_TAILS } from '../../shared/utils/port-names'

const migrations = readMigrationFiles({
  migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
})

const now = new Date('2026-12-14T10:00:00.000Z')
const seeded = seededPorts.map(port => ({ id: port.id, chart: port.public.chart }))
const spots = anchorages(seeded.map(port => port.chart))
const names = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail))

function request(index: number, change: Partial<FoundingRequest> = {}): FoundingRequest {
  return { name: names[index]!, chart: spots[index]!, produces: ['salt', 'fish'], wants: ['tea', 'iron'], flag: '#0e7490', language: 'de', fee: 3, ...change }
}

let db: SeaDatabase
let allowed: number

function found(founding: FoundingRequest, allow = () => true) {
  return foundPort(db, { request: founding, seeded, now, allow: () => {
    allowed++
    return allow()
  } })
}

beforeEach(() => {
  db = openDatabase(':memory:', migrations)
  allowed = 0
})

afterEach(() => {
  db.$client.close()
})

describe('founding a port', () => {
  it('keeps the port, with its server-only fields and the founding ticket', () => {
    const result = found(request(0))
    expect(result.ok).toBe(true)
    if (!result.ok)
      return
    expect(result.row).toMatchObject({ id: 'amberby', chartX: spots[0]!.x, chartY: spots[0]!.y, harbourFee: 3, language: 'de', ticket: result.ticket })
    expect(result.row.canary).toMatch(/^canary-amberby-[0-9a-f]{12}$/)
    expect(findFoundedPort(db, 'amberby')).toEqual(result.row)
    expect(countFoundedPorts(db)).toBe(1)
  })

  it('serves it as a tenant with public data, and the rest server-only', () => {
    const result = found(request(0))
    if (!result.ok)
      throw new Error('not founded')
    const tenant = toFoundedTenant(result.row)
    expect(tenant).toEqual({
      id: 'amberby',
      public: { name: 'Amberby', flag: '#0e7490', chart: spots[0], produces: ['salt', 'fish'], founded: true },
      harbourFee: 3,
      wants: ['tea', 'iron'],
      charter: false,
      canary: result.row.canary,
    })
    expect(JSON.stringify(tenant.public)).not.toContain(result.row.canary)
  })

  it('refuses a name a port has, seeded or founded', () => {
    found(request(0))
    expect(found(request(1, { name: 'amberby' }))).toEqual({ ok: false, reason: 'name-taken' })
    expect(found(request(1, { name: 'saltwick' }))).toEqual({ ok: false, reason: 'name-taken' })
  })

  it('refuses a spot that is taken, or no anchorage', () => {
    found(request(0))
    expect(found(request(1, { chart: spots[0] }))).toEqual({ ok: false, reason: 'spot-taken' })
    expect(found(request(1, { chart: { x: 61, y: 60 } }))).toEqual({ ok: false, reason: 'spot-taken' })
    expect(found(request(1, { chart: seeded[0]!.chart }))).toEqual({ ok: false, reason: 'spot-taken' })
  })

  it('counts against the founder\'s limit only a founding that would go ahead', () => {
    found(request(0))
    allowed = 0
    found(request(1, { name: 'amberby' }))
    found(request(1, { chart: spots[0] }))
    expect(allowed).toBe(0)
    expect(found(request(1), () => false)).toEqual({ ok: false, reason: 'too-many' })
    expect(allowed).toBe(1)
    expect(countFoundedPorts(db)).toBe(1)
  })

  it(`holds ${FOUNDED_PORTS_LIMIT} founded ports at once`, () => {
    for (let index = 0; index < FOUNDED_PORTS_LIMIT; index++)
      expect(found(request(index)).ok).toBe(true)
    expect(found(request(FOUNDED_PORTS_LIMIT))).toEqual({ ok: false, reason: 'full' })
    expect(listFoundedPortRows(db)).toHaveLength(FOUNDED_PORTS_LIMIT)
  })
})

describe('the founding ticket', () => {
  it('makes one harbour master, of its own port only', () => {
    const result = found(request(0))
    if (!result.ok)
      throw new Error('not founded')
    expect(takeFoundingTicket(db, 'saltwick', result.ticket)).toBe(false)
    expect(takeFoundingTicket(db, 'amberby', 'another-ticket')).toBe(false)
    expect(takeFoundingTicket(db, 'amberby', result.ticket)).toBe(true)
    expect(takeFoundingTicket(db, 'amberby', result.ticket)).toBe(false)
    expect(findFoundedPort(db, 'amberby')?.ticket).toBeNull()
  })
})

/** Founds the port of `request(index)`, and answers its row. */
function founded(index: number, change: Partial<FoundingRequest> = {}) {
  const result = found(request(index, change))
  if (!result.ok)
    throw new Error(`not founded: ${result.reason}`)
  return result.row
}

describe('the harbour master\'s settings', () => {
  it('change the fee and the flag of one port, and nothing else', () => {
    const port = founded(0)
    const other = founded(1)
    const updated = updatePortSettings(db, port.id, { fee: 9, flag: '#b91c1c' })
    expect(updated).toEqual({ ...port, harbourFee: 9, flag: '#b91c1c' })
    expect(findFoundedPort(db, other.id)).toEqual(other)
    expect(toFoundedTenant(updated!).public.flag).toBe('#b91c1c')
  })

  it('change nothing for a port that is gone, or seeded', () => {
    expect(updatePortSettings(db, 'saltwick', { fee: 9, flag: '#b91c1c' })).toBeUndefined()
    expect(updatePortSettings(db, 'amberby', { fee: 9, flag: '#b91c1c' })).toBeUndefined()
  })
})

describe('fees earned', () => {
  it('counts every fee a founded port is paid, and every docking, for no captain', () => {
    const port = founded(0, { fee: 4 })
    const id = createCaptain(db, { name: 'Salty Gull', port: 'saltwick', now }).id
    const sailed = setSail(db, { captain: id, from: 'saltwick', to: port.id, now })
    if (!sailed.ok)
      throw new Error('could not sail')
    expect(dockShip(db, { captain: id, ticket: sailed.ticket, from: 'saltwick', to: port.id, fee: 4, now })).toMatchObject({ ok: true, fee: 4 })
    expect(findFoundedPort(db, port.id)).toMatchObject({ feesEarned: 4, dockings: 1 })

    // A captain short of coins pays what they have, and the port counts that.
    db.update(captains).set({ coins: 1 }).where(eq(captains.id, id)).run()
    const again = setSail(db, { captain: id, from: port.id, to: 'saltwick', now })
    if (!again.ok)
      throw new Error('could not sail')
    dockShip(db, { captain: id, ticket: again.ticket, from: port.id, to: 'saltwick', fee: 4, now })
    const back = setSail(db, { captain: id, from: 'saltwick', to: port.id, now })
    if (!back.ok)
      throw new Error('could not sail')
    expect(dockShip(db, { captain: id, ticket: back.ticket, from: 'saltwick', to: port.id, fee: 4, now })).toMatchObject({ ok: true, fee: 0 })
    expect(findFoundedPort(db, port.id)).toMatchObject({ feesEarned: 4, dockings: 2 })
  })
})

describe('the nearest seeded port', () => {
  it('is the seeded port closest on the chart', () => {
    for (const port of seeded)
      expect(nearestSeededPort(seeded, { x: port.chart.x + 5, y: port.chart.y - 5 })).toBe(port.id)
    expect(nearestSeededPort(seeded, { x: 60, y: 60 })).toBe('saltwick')
    expect(() => nearestSeededPort([], { x: 60, y: 60 })).toThrow()
  })
})

describe('removing a founded port', () => {
  function ship(name: string, port: string) {
    return createCaptain(db, { name, port, now }).id
  }

  function sail(captain: string, from: string, to: string, at = now) {
    const result = setSail(db, { captain, from, to, now: at })
    if (!result.ok)
      throw new Error(`could not sail: ${result.reason}`)
    return result.ticket
  }

  function remove(port: string, at = now) {
    return removeFoundedPort(db, { port, reason: 'closed', seeded, now: at })
  }

  it('takes the port and its ledger, keeps its name, and leaves other ports and scores alone', () => {
    const port = founded(0)
    const other = founded(1)
    const captain = ship('Salty Gull', port.id)
    portLedger(db, port.id).record(db, { captainId: captain, day: '2026-12-14', good: 'salt', side: 'buy', units: 2, total: 10, createdAt: now })
    portLedger(db, other.id).record(db, { captainId: captain, day: '2026-12-14', good: 'fish', side: 'buy', units: 1, total: 5, createdAt: now })

    const removed = remove(port.id)
    expect(removed).toMatchObject({ row: port, trades: 1, moved: 1, turnedBack: 0 })
    expect(findFoundedPort(db, port.id)).toBeUndefined()
    expect(findFoundedPort(db, other.id)).toEqual(other)
    expect(portLedger(db, port.id).count()).toBe(0)
    expect(portLedger(db, other.id).count()).toBe(1)
    expect(db.select().from(trades).all()).toHaveLength(1)
    expect(isRetiredPortName(db, port.id)).toBe(true)
    expect(listRetiredPortNames(db)).toEqual([port.id])
    expect(remove(port.id)).toBeUndefined()
  })

  it('never founds a port of that name again', () => {
    const port = founded(0)
    remove(port.id)
    expect(found(request(0))).toEqual({ ok: false, reason: 'name-taken' })
    // Its spot is free again.
    expect(found(request(1, { chart: spots[0] })).ok).toBe(true)
  })

  it('moves the ships docked there to the nearest seeded port', () => {
    const port = founded(0)
    const docked = ship('Salty Gull', port.id)
    const elsewhere = ship('Wily Otter', 'gullhaven')
    const removed = remove(port.id)
    const nearest = nearestSeededPort(seeded, { x: port.chartX, y: port.chartY })
    expect(removed).toMatchObject({ movedTo: nearest, moved: 1 })
    expect(findCaptain(db, docked)).toMatchObject({ port: nearest, voyages: 0 })
    expect(findCaptain(db, elsewhere)).toMatchObject({ port: 'gullhaven' })
  })

  it('turns ships bound there back to the port they left, with no voyage spent, and lets ships that left it sail on', () => {
    const port = founded(0)
    const bound = ship('Salty Gull', 'tidemoor')
    sail(bound, 'tidemoor', port.id)
    const leaving = ship('Wily Otter', port.id)
    const ticket = sail(leaving, port.id, 'gullhaven')
    expect(findCaptain(db, bound)).toMatchObject({ port: null, voyages: 1 })

    expect(remove(port.id)).toMatchObject({ moved: 0, turnedBack: 1 })
    expect(findCaptain(db, bound)).toMatchObject({ port: 'tidemoor', departedFrom: null, boundFor: null, ticket: null, voyages: 0 })
    expect(findCaptain(db, leaving)).toMatchObject({ port: null, departedFrom: port.id, boundFor: 'gullhaven', ticket, voyages: 1 })
    expect(dockShip(db, { captain: leaving, ticket, from: port.id, to: 'gullhaven', fee: 6, now })).toMatchObject({ ok: true })
  })

  it('turns a ship back to the nearest seeded port when the port it left is gone too', () => {
    const left = founded(0)
    const port = founded(1)
    const bound = ship('Salty Gull', left.id)
    sail(bound, left.id, port.id)
    remove(left.id)
    remove(port.id)
    expect(findCaptain(db, bound)).toMatchObject({ port: nearestSeededPort(seeded, { x: port.chartX, y: port.chartY }), boundFor: null })
  })

  it('counts back no voyage of an earlier day', () => {
    const port = founded(0)
    const bound = ship('Salty Gull', 'tidemoor')
    sail(bound, 'tidemoor', port.id)
    db.update(captains).set({ day: '2026-12-13' }).where(eq(captains.id, bound)).run()
    remove(port.id)
    expect(findCaptain(db, bound)).toMatchObject({ port: 'tidemoor', voyages: 1 })
  })

  it('refuses a ticket bound for it once it is gone', () => {
    const port = founded(0)
    const bound = ship('Salty Gull', 'tidemoor')
    const ticket = sail(bound, 'tidemoor', port.id)
    remove(port.id)
    expect(dockShip(db, { captain: bound, ticket, from: 'tidemoor', to: port.id, fee: 3, now })).toEqual({ ok: false, reason: 'used' })
  })
})
