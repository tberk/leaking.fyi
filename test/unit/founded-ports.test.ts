import { fileURLToPath } from 'node:url'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import type { SeaDatabase } from '../../server/database/open'
import { openDatabase } from '../../server/database/open'
import { countFoundedPorts, findFoundedPort, foundPort, listFoundedPortRows, takeFoundingTicket, toFoundedTenant } from '../../server/utils/founded-ports'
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
