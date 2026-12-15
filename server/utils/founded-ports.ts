import { randomBytes, randomUUID } from 'node:crypto'
import { and, count, eq } from 'drizzle-orm'
import type { Tenant } from '#tenancy'
import type { FoundingRefusal, FoundingRequest } from '../../shared/types/harbour-office'
import type { ChartPoint } from '../../shared/utils/harbour-office'
import { FOUNDED_PORTS_LIMIT, freeAnchorages } from '../../shared/utils/harbour-office'
import { displayPortName } from '../../shared/utils/port-names'
import type { SeaDatabase, SeaQueries } from '../database/open'
import type { PortRow } from '../database/schema'
import { ports } from '../database/schema'

/**
 * Founded ports, as the database keeps them. The lookup resolver reads them
 * one host at a time; the sea's list of ports reads them all.
 */

/** A founded port as the module serves it: public data for every visitor, the rest server-only. */
export function toFoundedTenant(row: PortRow): Tenant {
  return {
    id: row.id,
    public: {
      name: displayPortName(row.id),
      flag: row.flag,
      chart: { x: row.chartX, y: row.chartY },
      produces: row.produces,
      founded: true,
    },
    harbourFee: row.harbourFee,
    wants: row.wants,
    canary: row.canary,
  }
}

export function findFoundedPort(db: SeaQueries, id: string): PortRow | undefined {
  return db.select().from(ports).where(eq(ports.id, id)).get()
}

/** Every founded port, the oldest first. */
export function listFoundedPortRows(db: SeaQueries): PortRow[] {
  return db.select().from(ports).orderBy(ports.foundedAt, ports.id).all()
}

export function countFoundedPorts(db: SeaQueries): number {
  return db.select({ value: count() }).from(ports).get()?.value ?? 0
}

export type FoundingResult
  = { ok: true, row: PortRow, ticket: string }
    | { ok: false, reason: Exclude<FoundingRefusal, 'closed'> }

/**
 * Founds a port, in one transaction that checks the sea has room for it, its
 * name is no port's yet, its spot is a free anchorage, and only then lets
 * `allow` count the founding against the founder's limit: a founding that
 * fails for any other reason costs the founder nothing.
 *
 * `seeded` are the seeded ports: their names are taken, and the anchorages
 * lie clear of them. The row keeps the id of the founding ticket to issue.
 */
export function foundPort(
  db: SeaDatabase,
  options: {
    request: FoundingRequest
    seeded: readonly { id: string, chart: ChartPoint }[]
    now: Date
    allow: () => boolean
  },
): FoundingResult {
  const { request, seeded, now } = options
  return db.transaction((tx) => {
    const founded = listFoundedPortRows(tx)
    if (founded.length >= FOUNDED_PORTS_LIMIT)
      return { ok: false, reason: 'full' }
    if (seeded.some(port => port.id === request.name) || founded.some(port => port.id === request.name))
      return { ok: false, reason: 'name-taken' }
    const free = freeAnchorages(seeded.map(port => port.chart), founded.map(port => ({ x: port.chartX, y: port.chartY })))
    if (!free.some(spot => spot.x === request.chart.x && spot.y === request.chart.y))
      return { ok: false, reason: 'spot-taken' }
    if (!options.allow())
      return { ok: false, reason: 'too-many' }

    const ticket = randomUUID()
    const row = tx.insert(ports).values({
      id: request.name,
      flag: request.flag,
      chartX: request.chart.x,
      chartY: request.chart.y,
      produces: request.produces,
      wants: request.wants,
      harbourFee: request.fee,
      language: request.language,
      canary: `canary-${request.name}-${randomBytes(6).toString('hex')}`,
      ticket,
      foundedAt: now,
    }).returning().get()
    return { ok: true, row, ticket }
  })
}

/**
 * Takes the founding ticket `ticket` of `port`, if it is the one the port's
 * row keeps, and clears it, so a ticket makes one harbour master. Answers
 * whether it was.
 */
export function takeFoundingTicket(db: SeaDatabase, port: string, ticket: string): boolean {
  return db.update(ports)
    .set({ ticket: null })
    .where(and(eq(ports.id, port), eq(ports.ticket, ticket)))
    .run()
    .changes > 0
}
