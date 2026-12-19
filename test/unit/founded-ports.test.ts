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
  abandonedAt,
  countFoundedPorts,
  findFoundedPort,
  findFoundedPortBySlug,
  forgetRestedPortNames,
  foundPort,
  foundedTenantAt,
  isRetiredPortName,
  listAbandonedPorts,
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
import { ABANDONED_AFTER_MS, anchorages, FOUNDED_PORTS_LIMIT, RETIRED_NAME_REST_MS } from '../../shared/utils/harbour-office'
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

function found(founding: FoundingRequest, allow = () => true, at = now) {
  return foundPort(db, {
    request: founding,
    seeded,
    now: at,
    destination: row => `https://${row.slug}.leaking.fyi/harbour-master`,
    allow: () => {
      allowed++
      return allow()
    },
  })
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
    expect(result.row).toMatchObject({ slug: 'alderbay', chartX: spots[0]!.x, chartY: spots[0]!.y, harbourFee: 3, language: 'de', ticket: result.ticket })
    expect(result.row.id).not.toBe(result.row.slug)
    expect(result.row.canary).toContain(`canary-${result.row.id}-`)
    expect(findFoundedPort(db, result.row.id)).toEqual(result.row)
    expect(findFoundedPortBySlug(db, 'alderbay')).toEqual(result.row)
    expect(findFoundedPort(db, 'alderbay')).toBeUndefined()
    expect(findFoundedPortBySlug(db, result.row.id)).toBeUndefined()
    expect(countFoundedPorts(db)).toBe(1)
  })

  it('serves it as a tenant with public data, site config out of search engines, and the rest server-only', () => {
    const result = found(request(0))
    if (!result.ok)
      throw new Error('not founded')
    const tenant = foundedTenantAt(result.row, 'leaking.fyi')
    expect(tenant).toEqual({
      id: result.row.id,
      primary: { domain: 'alderbay.leaking.fyi' },
      public: { slug: 'alderbay', name: 'Alderbay', flag: '#0e7490', chart: spots[0], produces: ['salt', 'fish'], language: 'de', founded: true },
      private: {
        harbourFee: 3,
        wants: ['tea', 'iron'],
        charter: false,
        canary: result.row.canary,
      },
      site: {
        name: 'Alderbay',
        defaultLocale: 'de',
        description: 'The port of Alderbay on leaking.fyi, a trading game in which every port is a tenant.',
        indexable: false,
      },
    })
    expect(foundedTenantAt(result.row, 'localhost').primary).toEqual({ domain: 'alderbay.localhost' })
    expect(JSON.stringify(tenant.public)).not.toContain(result.row.canary)
    // Site config is sent to the browser with every page.
    expect(JSON.stringify(tenant.site)).not.toContain(result.row.canary)
  })

  it('refuses a name a port has, seeded or founded', () => {
    found(request(0))
    expect(found(request(1, { name: 'alderbay' }))).toEqual({ ok: false, reason: 'name-taken' })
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
    found(request(1, { name: 'alderbay' }))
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
    expect(takeFoundingTicket(db, result.row.id, 'another-ticket')).toBe(false)
    expect(takeFoundingTicket(db, result.row.id, result.ticket)).toBe(true)
    expect(takeFoundingTicket(db, result.row.id, result.ticket)).toBe(false)
    expect(findFoundedPort(db, result.row.id)?.ticket).toBeNull()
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
    expect(updatePortSettings(db, 'alderbay', { fee: 9, flag: '#b91c1c' })).toBeUndefined()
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
    expect(isRetiredPortName(db, port.slug, now)).toBe(true)
    expect(listRetiredPortNames(db, now)).toEqual([port.slug])
    expect(remove(port.id)).toBeUndefined()
  })

  it('founds no port of that name for 30 days, then founds one again', () => {
    const port = founded(0)
    remove(port.id)
    expect(found(request(0))).toEqual({ ok: false, reason: 'name-taken' })
    // Its spot is free again.
    expect(found(request(1, { chart: spots[0] })).ok).toBe(true)

    const nearlyRested = new Date(now.getTime() + RETIRED_NAME_REST_MS - 1)
    expect(isRetiredPortName(db, port.slug, nearlyRested)).toBe(true)
    expect(found(request(0, { chart: spots[2] }), () => true, nearlyRested)).toEqual({ ok: false, reason: 'name-taken' })

    const rested = new Date(now.getTime() + RETIRED_NAME_REST_MS)
    expect(isRetiredPortName(db, port.slug, rested)).toBe(false)
    expect(listRetiredPortNames(db, rested)).toEqual([])
    const again = found(request(0, { chart: spots[2] }), () => true, rested)
    if (!again.ok)
      throw new Error(again.reason)
    expect(again.row).toMatchObject({ slug: port.slug, foundedAt: rested })
    expect(again.row.id).not.toBe(port.id)
    expect(findFoundedPortBySlug(db, port.slug)).toEqual(again.row)
    expect(removeFoundedPort(db, { port: port.id, reason: 'abandoned', seeded, now: rested })).toBeUndefined()
    expect(updatePortSettings(db, port.id, { fee: 7, flag: '#047857' })).toBeUndefined()
    expect(findFoundedPort(db, again.row.id)).toEqual(again.row)
    // The new port's name is its own: removing it rests the name once more.
    const later = new Date(rested.getTime() + 1000)
    expect(remove(again.row.id, later)).toMatchObject({ row: { id: again.row.id } })
    expect(isRetiredPortName(db, port.slug, later)).toBe(true)
  })

  it('moves a ship docked there to the port it last sailed from, where its captain holds a cookie', () => {
    const port = founded(0)
    const nearest = nearestSeededPort(seeded, { x: port.chartX, y: port.chartY })
    const from = seeded.find(other => other.id !== nearest)!.id
    const sailed = ship('Salty Gull', from)
    dockShip(db, { captain: sailed, ticket: sail(sailed, from, port.id), from, to: port.id, fee: 3, now })
    expect(findCaptain(db, sailed)).toMatchObject({ port: port.id, sailedFrom: from })
    const signedOn = ship('Wily Otter', port.id)
    const also = ship('Mossy Walrus', from)
    dockShip(db, { captain: also, ticket: sail(also, from, port.id), from, to: port.id, fee: 3, now })
    const elsewhere = ship('Steady Tern', 'gullhaven')

    const removed = remove(port.id)
    expect(removed).toMatchObject({ nearest, moved: 3, movedTo: [{ port: from, ships: 2 }, { port: nearest, ships: 1 }] })
    expect(findCaptain(db, sailed)).toMatchObject({ port: from, voyages: 1 })
    expect(findCaptain(db, also)).toMatchObject({ port: from })
    // A ship that signed on there sailed from nowhere: it goes to the nearest seeded port.
    expect(findCaptain(db, signedOn)).toMatchObject({ port: nearest, voyages: 0 })
    expect(findCaptain(db, elsewhere)).toMatchObject({ port: 'gullhaven' })
  })

  it('moves a ship to the nearest seeded port when the port it last sailed from is gone too', () => {
    const left = founded(0)
    const port = founded(1)
    const captain = ship('Salty Gull', left.id)
    dockShip(db, { captain, ticket: sail(captain, left.id, port.id), from: left.id, to: port.id, fee: 3, now })
    remove(left.id)
    const nearest = nearestSeededPort(seeded, { x: port.chartX, y: port.chartY })
    expect(remove(port.id)).toMatchObject({ moved: 1, movedTo: [{ port: nearest, ships: 1 }] })
    expect(findCaptain(db, captain)).toMatchObject({ port: nearest })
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

  it('turns a ship back to the port it sailed from before when the port it left is gone too', () => {
    const left = founded(0)
    const port = founded(1)
    const bound = ship('Salty Gull', 'kelpford')
    dockShip(db, { captain: bound, ticket: sail(bound, 'kelpford', left.id), from: 'kelpford', to: left.id, fee: 3, now })
    sail(bound, left.id, port.id)
    remove(left.id)
    remove(port.id)
    expect(findCaptain(db, bound)).toMatchObject({ port: 'kelpford', boundFor: null })
  })

  it('turns a ship back to the nearest seeded port when every port it sailed from is gone too', () => {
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

describe('abandoned ports', () => {
  const HOUR_MS = 60 * 60 * 1000
  const after = (ms: number) => new Date(now.getTime() + ms)

  function tradeAt(port: string, at: Date) {
    const captain = createCaptain(db, { name: 'Salty Gull', port, now: at }).id
    portLedger(db, port).record(db, { captainId: captain, day: at.toISOString().slice(0, 10), good: 'salt', side: 'buy', units: 1, total: 5, createdAt: at })
  }

  it('are founded ports with no trade for 24 hours since their founding', () => {
    const port = founded(0)
    expect(abandonedAt(db, port)).toEqual(after(ABANDONED_AFTER_MS))
    expect(listAbandonedPorts(db, after(ABANDONED_AFTER_MS))).toEqual([])
    expect(listAbandonedPorts(db, after(ABANDONED_AFTER_MS + 1)).map(row => row.id)).toEqual([port.id])
  })

  it('are founded ports whose latest trade is 24 hours old, while a trade starts the 24 hours again', () => {
    const traded = founded(0)
    const stale = founded(1)
    const fresh = founded(2)
    tradeAt(traded.id, after(20 * HOUR_MS))
    tradeAt(stale.id, after(HOUR_MS))
    tradeAt(fresh.id, after(2 * HOUR_MS))
    tradeAt(fresh.id, after(30 * HOUR_MS))
    expect(abandonedAt(db, traded)).toEqual(after(44 * HOUR_MS))
    expect(listAbandonedPorts(db, after(30 * HOUR_MS)).map(row => row.id)).toEqual([stale.id])
    expect(listAbandonedPorts(db, after(45 * HOUR_MS)).map(row => row.id)).toEqual([traded.id, stale.id])
    expect(listAbandonedPorts(db, after(55 * HOUR_MS)).map(row => row.id)).toEqual([traded.id, stale.id, fresh.id])
  })

  it('never include a seeded port, whatever its ledger', () => {
    tradeAt('saltwick', after(-100 * HOUR_MS))
    expect(listAbandonedPorts(db, after(100 * HOUR_MS))).toEqual([])
  })

  it('stay when a trade came in after the port was found idle', () => {
    const port = founded(0)
    const at = after(ABANDONED_AFTER_MS + HOUR_MS)
    const idleSince = new Date(at.getTime() - ABANDONED_AFTER_MS)
    expect(listAbandonedPorts(db, at)).toHaveLength(1)
    tradeAt(port.id, after(ABANDONED_AFTER_MS + 1))
    expect(removeFoundedPort(db, { port: port.id, reason: 'abandoned', seeded, now: at, idleSince })).toBeUndefined()
    expect(findFoundedPort(db, port.id)).toBeDefined()

    const later = after(3 * ABANDONED_AFTER_MS)
    const removed = removeFoundedPort(db, { port: port.id, reason: 'abandoned', seeded, now: later, idleSince: new Date(later.getTime() - ABANDONED_AFTER_MS) })
    expect(removed).toMatchObject({ row: { id: port.id }, trades: 1 })
    expect(isRetiredPortName(db, port.slug, later)).toBe(true)
  })
})

describe('names that rest', () => {
  it('are forgotten once they have rested, and only then', () => {
    const first = founded(0)
    const second = founded(1)
    removeFoundedPort(db, { port: first.id, reason: 'closed', seeded, now })
    const later = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    removeFoundedPort(db, { port: second.id, reason: 'abandoned', seeded, now: later })
    expect(forgetRestedPortNames(db, new Date(now.getTime() + RETIRED_NAME_REST_MS - 1))).toBe(0)
    expect(forgetRestedPortNames(db, new Date(now.getTime() + RETIRED_NAME_REST_MS))).toBe(1)
    expect(listRetiredPortNames(db, now)).toEqual([second.slug])
  })
})
