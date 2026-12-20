import { openToken, signToken, useSeaKey } from './sea-secret'

/**
 * Founding tickets: how the founder of a port becomes its harbour master.
 *
 * The harbour office is on the apex, and the harbour master's cookie belongs
 * to the new port's host alone, so the office hands the founder a ticket that
 * the port's `/harbour-master` swaps for that cookie. Like a docking ticket,
 * it is signed with a key of its own derived from `NUXT_SEA_SECRET`, holds
 * for a minute, names the one host it may be used on, and is used once: the
 * port's row keeps its id until it is taken (see `takeFoundingTicket`).
 */

/** What a founding ticket says, once its signature is checked. */
export interface FoundingTicketClaims {
  /** The ticket's own id, random, kept with the port until the ticket is used. */
  id: string
  /** The port founded. */
  port: string
  /** The one host the ticket may be used on, as the module normalises it. */
  host: string
  /** When the ticket stops holding, in seconds since the epoch. */
  expiresAt: number
}

/** How long a founding ticket holds, in seconds. */
export const FOUNDING_TICKET_LIFETIME = 60

/** The prefix of a founding ticket, which names its format. */
const FOUNDING_TICKET_PREFIX = 'f2'

/** The founding ticket key, or `null` when `NUXT_SEA_SECRET` is not set to at least 32 characters. */
export function useFoundingTicketKey(): Buffer | null {
  return useSeaKey('founding-ticket')
}

export function signFoundingTicket(claims: FoundingTicketClaims, key: Buffer): string {
  return signToken(FOUNDING_TICKET_PREFIX, claims, key)
}

function isFoundingTicketClaims(value: unknown): value is FoundingTicketClaims {
  if (!value || typeof value !== 'object')
    return false
  const claims = value as Record<string, unknown>
  return typeof claims.id === 'string'
    && typeof claims.port === 'string'
    && typeof claims.host === 'string'
    && typeof claims.expiresAt === 'number'
    && Number.isInteger(claims.expiresAt)
}

/** What a founding ticket presented at a host is good for. */
export type FoundingTicketCheck
  = { ok: true, claims: FoundingTicketClaims }
    | { ok: false, reason: 'invalid' | 'elsewhere' | 'expired' }

/**
 * Checks a founding ticket presented at `host`, a port's host: its signature,
 * the host and port it names and its age. Whether it was used already is for
 * the database to say.
 */
export function verifyFoundingTicket(token: string, key: Buffer, expected: { host: string, port: string, now: Date }): FoundingTicketCheck {
  const claims = openToken(FOUNDING_TICKET_PREFIX, token, key)
  if (!isFoundingTicketClaims(claims))
    return { ok: false, reason: 'invalid' }
  if (claims.host !== expected.host || claims.port !== expected.port)
    return { ok: false, reason: 'elsewhere' }
  if (Math.floor(expected.now.getTime() / 1000) >= claims.expiresAt)
    return { ok: false, reason: 'expired' }
  return { ok: true, claims }
}
