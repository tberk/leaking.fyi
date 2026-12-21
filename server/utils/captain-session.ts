import type { H3Event } from 'h3'
import { isLoopbackHost } from '../../shared/utils/hosts'
import { deriveSeaKey, openToken, signToken, useSeaKey } from './sea-secret'

/**
 * The session of a captain on one host: a cookie that holds the captain's id,
 * signed with a key derived from `NUXT_SEA_SECRET`.
 *
 * Every host keeps a cookie of its own. It is host-only (no `Domain`), so the
 * browser sends it to the host that set it and no other, and in production it
 * is named `__Host-captain`, a prefix the browser accepts only from a `Secure`
 * cookie with `Path=/` and no `Domain`, so no other subdomain of the sea can
 * set or overwrite it. The signature names the host and the port as well, so
 * a cookie copied to another host is refused there too.
 *
 * The cookie is not sealed with h3's `useSession`: that sets a cookie on every
 * request that reads a session, a stranger's included, and the session holds
 * an id that is no secret, so a signature is all it needs.
 */

/** What the cookie of a host says, once its signature is checked. */
export interface CaptainClaims {
  /** The captain's id in the database. */
  captain: string
  /** The port the cookie was issued in. */
  port: string
  /** The normalized hostname. */
  host: string
  /** When the cookie was issued, in seconds since the epoch. */
  issuedAt: number
}

/** How long a cookie lives: as long as a captain may idle before being removed. */
export const SESSION_MAX_AGE = 30 * 24 * 60 * 60

/** A cookie this old is issued again when the captain is seen, so it lives on with them. */
export const SESSION_REFRESH_AGE = 24 * 60 * 60

/** The prefix of a session token, which names its format. */
const TOKEN_PREFIX = 'v2'

export function captainCookie(host: string) {
  return isLoopbackHost(host)
    ? { name: 'captain', secure: false, path: '/' }
    : { name: '__Host-captain', secure: true, path: '/' }
}

/** The key that signs session cookies, derived from the sea's secret for this purpose alone. */
export function deriveSessionKey(secret: string): Buffer {
  return deriveSeaKey(secret, 'captain-session')
}

/** The value of a session cookie: the claims and their signature. */
export function signCaptainToken(claims: CaptainClaims, key: Buffer): string {
  return signToken(TOKEN_PREFIX, claims, key)
}

function isClaims(value: unknown): value is CaptainClaims {
  if (!value || typeof value !== 'object')
    return false
  const claims = value as Record<string, unknown>
  return typeof claims.captain === 'string'
    && typeof claims.port === 'string'
    && typeof claims.host === 'string'
    && typeof claims.issuedAt === 'number'
    && Number.isInteger(claims.issuedAt)
}

/**
 * The claims of a session cookie, when its signature holds, it was issued for
 * `host` and `port`, and it has not expired. `null` for anything else.
 */
export function verifyCaptainToken(
  token: string,
  key: Buffer,
  expected: { host: string, port: string, now: Date },
): CaptainClaims | null {
  const claims = openToken(TOKEN_PREFIX, token, key)
  if (!isClaims(claims) || claims.host !== expected.host || claims.port !== expected.port)
    return null

  const age = Math.floor(expected.now.getTime() / 1000) - claims.issuedAt
  if (age < 0 || age >= SESSION_MAX_AGE)
    return null
  return claims
}

/**
 * The session key, or `null` when `NUXT_SEA_SECRET` is not set to at least 32
 * characters.
 */
export function useSessionKey(): Buffer | null {
  return useSeaKey('captain-session')
}

/** Where a request on a port was resolved, and the port. */
export interface PortRequest {
  /** The host, as the module normalises it. */
  host: string
  port: string
}

/** Where a request on a port was resolved, and the port; a 404 anywhere else. */
export function requirePortHost(event: H3Event): PortRequest {
  const tenant = requireTenant(event)
  const tenancy = getTenancy(event)
  const host = tenancy?.host
  if (!host)
    throw createError({ status: 404 })
  return { host, port: tenant.id }
}

function cookieOptions(cookie: { secure: boolean, path: string }) {
  return { path: cookie.path, httpOnly: true, secure: cookie.secure, sameSite: 'lax' as const }
}

/**
 * The claims of the request's session cookie on this port's host, or `null`
 * when there is none, or it is not valid here. A cookie that is not valid here
 * is removed, so the browser stops sending it.
 */
export function readCaptainSession(event: H3Event): CaptainClaims | null {
  const { host, port } = requirePortHost(event)
  const cookie = captainCookie(host)
  const token = getCookie(event, cookie.name)
  if (!token)
    return null
  const key = useSessionKey()
  const claims = key ? verifyCaptainToken(token, key, { host, port, now: new Date() }) : null
  if (!claims && key)
    clearCaptainSession(event)
  return claims
}

/** Sets this host's session cookie for a captain. */
export function startCaptainSession(event: H3Event, captain: string): void {
  const { host, port } = requirePortHost(event)
  const key = useSessionKey()
  if (!key)
    throw createError({ status: 503, statusText: 'Captains cannot sign on at the moment' })
  const cookie = captainCookie(host)
  const claims: CaptainClaims = { captain, port, host, issuedAt: Math.floor(Date.now() / 1000) }
  setCookie(event, cookie.name, signCaptainToken(claims, key), {
    ...cookieOptions(cookie),
    maxAge: SESSION_MAX_AGE,
  })
}

/** Removes this host's session cookie. */
export function clearCaptainSession(event: H3Event): void {
  const { host } = requirePortHost(event)
  const cookie = captainCookie(host)
  deleteCookie(event, cookie.name, cookieOptions(cookie))
}

/**
 * Refuses a request that a page of another origin sent, such as another port
 * posting to this one: browsers name the origin of every `POST` and `DELETE`.
 * The cookie's `SameSite=Lax` does not cover this, as all ports are one site.
 * In-process calls, such as the leak report's, send no origin.
 */
export function assertSameOrigin(event: H3Event): void {
  const origin = getRequestHeader(event, 'origin')
  // The browser stays on its real origin during development simulation.
  if (origin !== undefined && origin !== getRequestURL(event).origin)
    throw createError({ status: 403, statusText: 'Cross-origin request' })
}

/**
 * A second tab can replace the cookie when a new port inherits the host.
 * Compare the page's ID with the resolved port before acting on that cookie.
 * Direct reads without a page ID still use the current port and session.
 */
export function assertPagePort(event: H3Event): void {
  const expected = getRequestHeader(event, 'x-port-id')
  if (expected === undefined && event.method === 'GET')
    return
  if (!expected)
    throw createError({ status: 400, statusText: 'Missing page port' })
  if (expected !== requireTenant(event).id)
    throw createError({ status: 409, statusText: 'The port at this address has changed' })
}
