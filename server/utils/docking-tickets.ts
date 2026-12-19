import { deriveSeaKey, openToken, signToken, useSeaKey } from './sea-secret'

/**
 * Docking tickets: how a ship moves from one port's host to another's.
 *
 * Hosts share no cookie, so "Set sail" on one port asks its server for a
 * ticket, and the browser takes it to the destination's `/dock`, which swaps
 * it for a session cookie of its own. A ticket is signed with a key derived
 * from `NUXT_SEA_SECRET`, holds for a minute, and names the captain, both
 * ports and the exact destination host, including the path prefix in the
 * bay. The captain's row keeps the ID of the one ticket that may still dock.
 * Docking clears it (see `server/utils/voyages.ts`).
 */

/** What a docking ticket says, once its signature is checked. */
export interface TicketClaims {
  /** The ticket's own id, random, kept with the captain until the ticket is used. */
  id: string
  /** The captain's id in the database. */
  captain: string
  /** The port the ticket was issued in. */
  from: string
  /** The destination ID stays bound to this founding even if the host is reused. */
  to: string
  /**
   * The one place the ticket may be used at: the host, as the module
   * normalises it, followed by the path prefix of a port in the bay, such as
   * `leaking.fyi/calmcove` (`portPlace`).
   */
  host: string
  /** When the ticket stops holding, in seconds since the epoch. */
  expiresAt: number
}

/** How long a ticket holds, in seconds. */
export const TICKET_LIFETIME = 60

/** The prefix of a ticket, which names its format. */
const TICKET_PREFIX = 't2'

/** The key that signs docking tickets, derived from the sea's secret for this purpose alone. */
export function deriveTicketKey(secret: string): Buffer {
  return deriveSeaKey(secret, 'docking-ticket')
}

/** The ticket key, or `null` when `NUXT_SEA_SECRET` is not set to at least 32 characters. */
export function useTicketKey(): Buffer | null {
  return useSeaKey('docking-ticket')
}

export function signTicket(claims: TicketClaims, key: Buffer): string {
  return signToken(TICKET_PREFIX, claims, key)
}

function isTicketClaims(value: unknown): value is TicketClaims {
  if (!value || typeof value !== 'object')
    return false
  const claims = value as Record<string, unknown>
  return typeof claims.id === 'string'
    && typeof claims.captain === 'string'
    && typeof claims.from === 'string'
    && typeof claims.to === 'string'
    && typeof claims.host === 'string'
    && typeof claims.expiresAt === 'number'
    && Number.isInteger(claims.expiresAt)
}

/**
 * What a ticket presented at a host is good for. A ticket of this server that
 * is for another host, or has expired, keeps its claims, which name the port
 * it came from.
 */
export type TicketCheck
  = { ok: true, claims: TicketClaims }
    | { ok: false, reason: 'invalid' }
    | { ok: false, reason: 'elsewhere' | 'expired', claims: TicketClaims }

/**
 * Checks a ticket presented at `host`, a place with the path prefix of a port
 * in the bay: its signature, the place it names and its age. Whether it was used already is for the database to say.
 *
 * The signature is checked first, so nothing a ticket claims is believed, nor
 * told back, before it is known to come from this server.
 */
export function verifyTicket(token: string, key: Buffer, expected: { host: string, port: string, now: Date }): TicketCheck {
  const claims = openToken(TICKET_PREFIX, token, key)
  if (!isTicketClaims(claims))
    return { ok: false, reason: 'invalid' }
  if (claims.host !== expected.host || claims.to !== expected.port)
    return { ok: false, reason: 'elsewhere', claims }
  if (Math.floor(expected.now.getTime() / 1000) >= claims.expiresAt)
    return { ok: false, reason: 'expired', claims }
  return { ok: true, claims }
}
