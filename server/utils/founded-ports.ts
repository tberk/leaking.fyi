import { randomBytes, randomUUID } from 'node:crypto'
import { and, count, eq, isNull } from 'drizzle-orm'
import type { Tenant } from '#tenancy'
import type { FoundingRefusal, FoundingRequest, PortSettings } from '../../shared/types/harbour-office'
import { utcDay } from '../../shared/utils/captains'
import type { ChartPoint } from '../../shared/utils/harbour-office'
import { FOUNDED_PORTS_LIMIT, freeAnchorages } from '../../shared/utils/harbour-office'
import { displayPortName } from '../../shared/utils/port-names'
import type { SeaDatabase, SeaQueries } from '../database/open'
import type { PortRow, RetiredPortNameRow } from '../database/schema'
import { captains, ports, retiredPortNames, trades } from '../database/schema'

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
    // A founded port has no way to get the charter, and trades half the stock.
    charter: false,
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

/** The names of founded ports that are gone, which are never used again. */
export function listRetiredPortNames(db: SeaQueries): string[] {
  return db.select({ name: retiredPortNames.name }).from(retiredPortNames).orderBy(retiredPortNames.name).all().map(row => row.name)
}

export function isRetiredPortName(db: SeaQueries, name: string): boolean {
  return db.select({ name: retiredPortNames.name }).from(retiredPortNames).where(eq(retiredPortNames.name, name)).get() !== undefined
}

export type FoundingResult
  = { ok: true, row: PortRow, ticket: string }
    | { ok: false, reason: Exclude<FoundingRefusal, 'closed'> }

/**
 * Founds a port, in one transaction that checks the sea has room for it, its
 * name is no port's yet and was never one that is gone, its spot is a free
 * anchorage, and only then lets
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
    if (seeded.some(port => port.id === request.name) || founded.some(port => port.id === request.name) || isRetiredPortName(tx, request.name))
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

/**
 * Changes what the harbour master of `port` may change: the harbour fee and
 * the flag. Answers the port as it is now, or `undefined` when it is gone.
 */
export function updatePortSettings(db: SeaQueries, port: string, settings: PortSettings): PortRow | undefined {
  return db.update(ports)
    .set({ harbourFee: settings.fee, flag: settings.flag })
    .where(eq(ports.id, port))
    .returning()
    .get()
}

/** The seeded port nearest to `point` on the chart, where ships of a port that is gone are moved. */
export function nearestSeededPort(seeded: readonly { id: string, chart: ChartPoint }[], point: ChartPoint): string {
  let nearest: string | undefined
  let distance = Infinity
  for (const port of seeded) {
    const next = Math.hypot(port.chart.x - point.x, port.chart.y - point.y)
    if (next < distance) {
      nearest = port.id
      distance = next
    }
  }
  if (!nearest)
    throw new Error('[leaking.fyi] The sea has no seeded port to move ships to.')
  return nearest
}

/** What removing a founded port did. */
export interface RemovedPort {
  /** The port's row as it was. */
  row: PortRow
  /** The seeded port its docked ships were moved to. */
  movedTo: string
  /** How many ships lay docked there, and were moved. */
  moved: number
  /** How many ships were bound for it, and were turned back. */
  turnedBack: number
  /** How many trades its ledger held. */
  trades: number
}

/**
 * Removes the founded port `port`, in one transaction: its row and its
 * ledger go, its name is kept so it is never used again, ships docked there
 * move to the nearest seeded port, and ships bound for it are turned back to
 * the port they left, docked there with no fee and no voyage spent (today's
 * count goes back by one; a voyage of an earlier day was spent on that day).
 * Scores stay. Ships that left it for another port sail on: their tickets
 * name it as the port they left, not as their destination.
 *
 * Its tenant storage is the caller's to clear, as it is not in this
 * transaction. Answers `undefined` when there is no such port.
 */
export function removeFoundedPort(
  db: SeaDatabase,
  options: {
    port: string
    reason: RetiredPortNameRow['reason']
    seeded: readonly { id: string, chart: ChartPoint }[]
    now: Date
  },
): RemovedPort | undefined {
  const { port, reason, seeded, now } = options
  return db.transaction((tx) => {
    const row = findFoundedPort(tx, port)
    if (!row)
      return undefined
    const movedTo = nearestSeededPort(seeded, { x: row.chartX, y: row.chartY })

    const moved = tx.update(captains)
      .set({ port: movedTo })
      .where(eq(captains.port, port))
      .run()
      .changes

    // The ports a ship may be turned back to: every port but this one.
    const remaining = new Set([...seeded.map(other => other.id), ...listFoundedPortRows(tx).map(other => other.id)])
    remaining.delete(port)
    const today = utcDay(now)
    const bound = tx.select().from(captains).where(and(isNull(captains.port), eq(captains.boundFor, port))).all()
    for (const ship of bound) {
      const back = ship.departedFrom && remaining.has(ship.departedFrom) ? ship.departedFrom : movedTo
      tx.update(captains)
        .set({
          port: back,
          departedFrom: null,
          boundFor: null,
          ticket: null,
          voyages: ship.day === today ? Math.max(0, ship.voyages - 1) : ship.voyages,
        })
        .where(eq(captains.id, ship.id))
        .run()
    }

    const ledger = tx.delete(trades).where(eq(trades.port, port)).run().changes
    tx.insert(retiredPortNames).values({ name: port, reason, retiredAt: now }).run()
    tx.delete(ports).where(eq(ports.id, port)).run()
    return { row, movedTo, moved, turnedBack: bound.length, trades: ledger }
  })
}
