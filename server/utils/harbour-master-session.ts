import type { H3Event } from 'h3'
import { isLoopbackHost, requirePortHost, SESSION_MAX_AGE } from './captain-session'
import { openToken, signToken, useSeaKey } from './sea-secret'

/**
 * The harbour master's session on a founded port's host: a cookie of its own,
 * apart from any captain's, set when the founder takes office with the
 * founding ticket. It is host-only and, in production, named
 * `__Host-harbourmaster`, like the captain's cookie, and signed with a key of
 * its own, naming the host and the port. A lost cookie is a lost office.
 */

/** What the harbour master's cookie says, once its signature is checked. */
export interface HarbourMasterClaims {
  /** The port the cookie makes its bearer harbour master of. */
  port: string
  /** The host the cookie was issued for, as the module normalises it. */
  host: string
  /** When the cookie was issued, in seconds since the epoch. */
  issuedAt: number
}

/** The prefix of a harbour master's token, which names its format. */
const TOKEN_PREFIX = 'h1'

/** The harbour master's cookie of a host: `__Host-` needs HTTPS, which `*.localhost` lacks. */
export function harbourMasterCookie(host: string): { name: string, secure: boolean } {
  return isLoopbackHost(host)
    ? { name: 'harbourmaster', secure: false }
    : { name: '__Host-harbourmaster', secure: true }
}

/** The key that signs harbour masters' cookies, or `null` without the sea's secret. */
export function useHarbourMasterKey(): Buffer | null {
  return useSeaKey('harbour-master')
}

export function signHarbourMasterToken(claims: HarbourMasterClaims, key: Buffer): string {
  return signToken(TOKEN_PREFIX, claims, key)
}

function isClaims(value: unknown): value is HarbourMasterClaims {
  if (!value || typeof value !== 'object')
    return false
  const claims = value as Record<string, unknown>
  return typeof claims.port === 'string'
    && typeof claims.host === 'string'
    && typeof claims.issuedAt === 'number'
    && Number.isInteger(claims.issuedAt)
}

/**
 * The claims of a harbour master's cookie, when its signature holds, it was
 * issued for `host` and `port`, and it has not expired. `null` for anything else.
 */
export function verifyHarbourMasterToken(
  token: string,
  key: Buffer,
  expected: { host: string, port: string, now: Date },
): HarbourMasterClaims | null {
  const claims = openToken(TOKEN_PREFIX, token, key)
  if (!isClaims(claims) || claims.host !== expected.host || claims.port !== expected.port)
    return null
  const age = Math.floor(expected.now.getTime() / 1000) - claims.issuedAt
  return age >= 0 && age < SESSION_MAX_AGE ? claims : null
}

function cookieOptions(secure: boolean) {
  return { path: '/', httpOnly: true, secure, sameSite: 'lax' as const }
}

/** Makes the bearer of this request the harbour master of this port's host. */
export function startHarbourMasterSession(event: H3Event): void {
  const { host, port } = requirePortHost(event)
  const key = useHarbourMasterKey()
  if (!key)
    throw createError({ status: 503, statusText: 'The harbour office is closed' })
  const cookie = harbourMasterCookie(host)
  const claims: HarbourMasterClaims = { port, host, issuedAt: Math.floor(Date.now() / 1000) }
  setCookie(event, cookie.name, signHarbourMasterToken(claims, key), { ...cookieOptions(cookie.secure), maxAge: SESSION_MAX_AGE })
}

/**
 * The claims of the request's harbour master cookie on this port's host, or
 * `null`. A cookie that is not valid here is removed.
 */
export function readHarbourMasterSession(event: H3Event): HarbourMasterClaims | null {
  const { host, port } = requirePortHost(event)
  const cookie = harbourMasterCookie(host)
  const token = getCookie(event, cookie.name)
  if (!token)
    return null
  const key = useHarbourMasterKey()
  const claims = key ? verifyHarbourMasterToken(token, key, { host, port, now: new Date() }) : null
  if (!claims && key)
    deleteCookie(event, cookie.name, cookieOptions(cookie.secure))
  return claims
}
