import { randomBytes, randomUUID } from 'node:crypto'
import { and, count, eq, gt, isNull, lt, lte, sql } from 'drizzle-orm'
import type { Tenant } from '#tenancy'
import type { FoundingRefusal, FoundingRequest, PortSettings } from '../../shared/types/harbour-office'
import { utcDay } from '../../shared/utils/captains'
import type { ChartPoint } from '../../shared/utils/harbour-office'
import { ABANDONED_AFTER_MS, FOUNDED_PORTS_LIMIT, freeAnchorages, RETIRED_NAME_REST_MS } from '../../shared/utils/harbour-office'
import { displayPortName } from '../../shared/utils/port-names'
import { portSite } from '../../shared/utils/site'
import type { SeaDatabase, SeaQueries } from '../database/open'
import type { PortRow, RetirementReason } from '../database/schema'
import { captains, ports, retiredPortNames, trades } from '../database/schema'
import { deleteProbeCaptains } from './captains'

/**
 * Founded ports, as the database keeps them. The lookup resolver reads them
 * one host at a time; the sea's list of ports reads them all.
 */

/** A founded port as the module serves it: public data for every visitor, the rest server-only. */
export function toFoundedTenant(row: PortRow): Tenant {
  const name = displayPortName(row.slug)
  return {
    id: row.id,
    public: {
      slug: row.slug,
      name,
      flag: row.flag,
      chart: { x: row.chartX, y: row.chartY },
      produces: row.produces,
      language: row.language,
      founded: true,
    },
    private: {
      harbourFee: row.harbourFee,
      wants: row.wants,
      // A founded port has no way to get the charter, and trades half the stock.
      charter: false,
      canary: row.canary,
    },
    // Out of search engines: a founded port is a visitor's, and may be gone within a day.
    site: portSite({ name, language: row.language, founded: true }),
  }
}

/** Bind this row to its exact address under the deployment root. */
export function foundedTenantAt(row: PortRow, rootDomain: string) {
  return { ...toFoundedTenant(row), primary: { domain: `${row.slug}.${rootDomain}` } }
}

export function findFoundedPort(db: SeaQueries, id: string): PortRow | undefined {
  return db.select().from(ports).where(eq(ports.id, id)).get()
}

/** Only host resolution selects a port by slug. All subsequent work uses its ID. */
export function findFoundedPortBySlug(db: SeaQueries, slug: string): PortRow | undefined {
  return db.select().from(ports).where(eq(ports.slug, slug)).get()
}

/** Every founded port, the oldest first. */
export function listFoundedPortRows(db: SeaQueries): PortRow[] {
  return db.select().from(ports).orderBy(ports.foundedAt, ports.slug).all()
}

export function countFoundedPorts(db: SeaQueries): number {
  return db.select({ value: count() }).from(ports).get()?.value ?? 0
}

/** A reservation expires even if the cleanup task has yet to run. */
export function listRetiredPortNames(db: SeaQueries, now: Date): string[] {
  return db.select({ slug: retiredPortNames.slug })
    .from(retiredPortNames)
    .where(gt(retiredPortNames.expiresAt, now))
    .orderBy(retiredPortNames.slug)
    .all()
    .map(row => row.slug)
}

export function isRetiredPortName(db: SeaQueries, slug: string, now: Date): boolean {
  return db.select({ slug: retiredPortNames.slug })
    .from(retiredPortNames)
    .where(and(eq(retiredPortNames.slug, slug), gt(retiredPortNames.expiresAt, now)))
    .get() !== undefined
}

export function forgetRestedPortNames(db: SeaQueries, now: Date): number {
  return db.delete(retiredPortNames).where(lte(retiredPortNames.expiresAt, now)).run().changes
}

/**
 * When a port last showed life: its latest trade, or its founding while it
 * has none. A port abandoned is one that has not for `ABANDONED_AFTER_MS`.
 */
// Written out in full: Drizzle leaves a column in `sql` unqualified, and an
// unqualified `id` in the subquery would be the trade's. The index on the
// ledger's port and time answers the subquery.
const lastTradeOrFounding = sql<number>`max("ports"."founded_at", coalesce((select max("trades"."created_at") from "trades" where "trades"."port" = "ports"."id"), 0))`

/** When the port `row` last traded, or was founded if it has not traded since. */
export function lastTradeOrFoundingAt(db: SeaQueries, row: PortRow): Date {
  return new Date(db.select({ at: lastTradeOrFounding }).from(ports).where(eq(ports.id, row.id)).get()?.at ?? row.foundedAt.getTime())
}

/** When the port `row` is abandoned, unless a ship trades there first. */
export function abandonedAt(db: SeaQueries, row: PortRow): Date {
  return new Date(lastTradeOrFoundingAt(db, row).getTime() + ABANDONED_AFTER_MS)
}

/**
 * The founded ports abandoned at `now`: founded more than `ABANDONED_AFTER_MS`
 * ago with no trade since, or with no trade in that long. The oldest first.
 */
export function listAbandonedPorts(db: SeaQueries, now: Date): PortRow[] {
  return db.select()
    .from(ports)
    .where(lt(lastTradeOrFounding, now.getTime() - ABANDONED_AFTER_MS))
    .orderBy(ports.foundedAt, ports.slug)
    .all()
}

export type FoundingResult
  = { ok: true, row: PortRow, ticket: string, url: string }
    | { ok: false, reason: FoundingRefusal }

/**
 * Founds a port, in one transaction that checks the sea has room for it, its
 * name is available and its spot is free and the directory accepts its address. Only then does
 * `allow` count the founding against the founder's limit. A founding that
 * fails for any other reason costs the founder nothing.
 *
 * `seeded` are the seeded ports: their names are taken, and the anchorages
 * lie clear of them. The name of a port that is gone is taken while it rests
 * (`RETIRED_NAME_REST_MS`), and forgotten once a port of it is founded again.
 * The row keeps the id of the founding ticket to issue.
 */
export function foundPort(
  db: SeaDatabase,
  options: {
    request: FoundingRequest
    seeded: readonly { id: string, chart: ChartPoint }[]
    now: Date
    destination: (row: PortRow) => string | null
    allow: () => boolean
  },
): FoundingResult {
  const { request, seeded, now } = options
  const slug = request.name
  return db.transaction((tx) => {
    const founded = listFoundedPortRows(tx)
    if (founded.length >= FOUNDED_PORTS_LIMIT)
      return { ok: false, reason: 'full' }
    if (seeded.some(port => port.id === slug) || founded.some(port => port.slug === slug) || isRetiredPortName(tx, slug, now))
      return { ok: false, reason: 'name-taken' }
    const free = freeAnchorages(seeded.map(port => port.chart), founded.map(port => ({ x: port.chartX, y: port.chartY })))
    if (!free.some(spot => spot.x === request.chart.x && spot.y === request.chart.y))
      return { ok: false, reason: 'spot-taken' }
    // The prefix keeps IDs distinct from generated names and valid in refusal URLs.
    const id = `p-${randomUUID()}`
    const ticket = randomUUID()
    const row: PortRow = {
      id,
      slug,
      flag: request.flag,
      chartX: request.chart.x,
      chartY: request.chart.y,
      produces: request.produces,
      wants: request.wants,
      harbourFee: request.fee,
      language: request.language,
      canary: `canary-${id}-${randomBytes(6).toString('hex')}`,
      ticket,
      foundedAt: now,
      feesEarned: 0,
      dockings: 0,
    }
    // Check address ownership before consuming the founder's quota or
    // changing the reservation. The URL helper never needs a database read.
    const url = options.destination(row)
    if (!url)
      return { ok: false, reason: 'closed' }
    if (!options.allow())
      return { ok: false, reason: 'too-many' }
    tx.delete(retiredPortNames).where(eq(retiredPortNames.slug, slug)).run()
    tx.insert(ports).values(row).run()
    return { ok: true, row, ticket, url }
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

/** The seeded port nearest to `point` on the chart, where ships of a port that is gone go when they have nowhere else. */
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

/** How many ships a removed port's docked ships went to one port. */
export interface MovedShips {
  port: string
  ships: number
}

/** What removing a founded port did. */
export interface RemovedPort {
  /** The port's row as it was. */
  row: PortRow
  /** The seeded port nearest to it, where ships went that had nowhere else to go. */
  nearest: string
  /** How many ships lay docked there, and were moved. */
  moved: number
  /** Where they were moved, the port that took the most first. */
  movedTo: MovedShips[]
  /** How many ships were bound for it, and were turned back. */
  turnedBack: number
  /** How many trades its ledger held. */
  trades: number
}

/**
 * Removes the founded port `port`, in one transaction: its row and its
 * ledger go, its name rests (see `foundPort`), and ships there are moved to a
 * port whose cookie their captain holds, as a captain is a cookie of each
 * host and the removed port's host is gone:
 *
 * - a ship docked there moves to the port it last sailed from, or to the
 *   nearest seeded port when it has none (it signed on there) or that port is
 *   gone too;
 * - a ship bound for it is turned back to the port it left (or else the one
 *   it sailed from before, or the nearest seeded port), docked there with no
 *   fee and no voyage spent: today's count goes back by one, while a voyage
 *   of an earlier day was spent on that day.
 *
 * Scores stay. Ships that left it for another port sail on: their tickets
 * name it as the port they left, not as their destination.
 *
 * With `idleSince`, the port is removed only if it has had no trade since
 * then (nor was founded since), so a trade made while the task that removes
 * abandoned ports decided keeps the port. Its tenant storage is the caller's
 * to clear, as it is not in this transaction. Answers `undefined` when there
 * is no such port, or it was not idle.
 */
export function removeFoundedPort(
  db: SeaDatabase,
  options: {
    port: string
    reason: RetirementReason
    seeded: readonly { id: string, chart: ChartPoint }[]
    now: Date
    idleSince?: Date
  },
): RemovedPort | undefined {
  const { port, reason, seeded, now, idleSince } = options
  return db.transaction((tx) => {
    const row = findFoundedPort(tx, port)
    if (!row)
      return undefined
    if (idleSince && lastTradeOrFoundingAt(tx, row).getTime() >= idleSince.getTime())
      return undefined
    const nearest = nearestSeededPort(seeded, { x: row.chartX, y: row.chartY })

    // The ports a ship may be moved to: every port but this one.
    const remaining = new Set([...seeded.map(other => other.id), ...listFoundedPortRows(tx).map(other => other.id)])
    remaining.delete(port)
    const refuge = (...candidates: (string | null)[]) => candidates.find(candidate => candidate !== null && remaining.has(candidate)) ?? nearest

    // The retired host will refuse sign-off. Remove its temporary captains
    // before counting or moving the ships docked here.
    deleteProbeCaptains(tx, port)
    const counts = new Map<string, number>()
    const docked = tx.select().from(captains).where(eq(captains.port, port)).all()
    for (const ship of docked) {
      const to = refuge(ship.sailedFrom)
      counts.set(to, (counts.get(to) ?? 0) + 1)
      tx.update(captains).set({ port: to }).where(eq(captains.id, ship.id)).run()
    }

    const today = utcDay(now)
    const bound = tx.select().from(captains).where(and(isNull(captains.port), eq(captains.boundFor, port))).all()
    for (const ship of bound) {
      tx.update(captains)
        .set({
          port: refuge(ship.departedFrom, ship.sailedFrom),
          departedFrom: null,
          boundFor: null,
          ticket: null,
          voyages: ship.day === today ? Math.max(0, ship.voyages - 1) : ship.voyages,
        })
        .where(eq(captains.id, ship.id))
        .run()
    }

    const ledger = tx.delete(trades).where(eq(trades.port, port)).run().changes
    tx.insert(retiredPortNames)
      .values({ slug: row.slug, reason, expiresAt: new Date(now.getTime() + RETIRED_NAME_REST_MS) })
      .run()
    tx.delete(ports).where(eq(ports.id, port)).run()
    const movedTo = [...counts].map(([to, ships]) => ({ port: to, ships })).sort((a, b) => b.ships - a.ships || a.port.localeCompare(b.port))
    return { row, nearest, moved: docked.length, movedTo, turnedBack: bound.length, trades: ledger }
  })
}
