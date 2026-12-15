import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'

/**
 * Keys and signed tokens from the sea's one secret, `NUXT_SEA_SECRET`.
 *
 * Each purpose gets a key of its own, derived with HKDF, so a token signed for
 * one purpose, such as a session cookie, is worth nothing as another, such as
 * a docking ticket.
 */

/** What a key derived from the sea's secret is for. */
export type SeaKeyPurpose = 'captain-session' | 'docking-ticket' | 'day-seed' | 'founding-ticket' | 'harbour-master'

/** The shortest secret the server accepts. */
export const SEA_SECRET_MIN_LENGTH = 32

/** A 32-byte key derived from the sea's secret for one purpose alone. */
export function deriveSeaKey(secret: string, purpose: SeaKeyPurpose): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'leaking.fyi', purpose, 32))
}

let warnedMissingSecret = false

/**
 * The key for `purpose`, or `null` when `NUXT_SEA_SECRET` is not set to at
 * least 32 characters. Development has a secret of its own in `nuxt.config.ts`.
 */
export function useSeaKey(purpose: SeaKeyPurpose): Buffer | null {
  // Nitro parses environment overrides, so a secret of digits arrives as a number.
  const secret = String(useRuntimeConfig().seaSecret ?? '')
  if (secret.length < SEA_SECRET_MIN_LENGTH) {
    if (!warnedMissingSecret) {
      warnedMissingSecret = true
      console.error('[leaking.fyi] NUXT_SEA_SECRET is not set to at least 32 characters, so captains cannot sign on or sail.')
    }
    return null
  }
  return deriveSeaKey(secret, purpose)
}

function signature(prefix: string, payload: string, key: Buffer): string {
  return createHmac('sha256', key).update(`${prefix}.${payload}`).digest('base64url')
}

/**
 * A signed token: `<prefix>.<claims as base64url JSON>.<HMAC-SHA256>`. The
 * prefix names the token's format and is signed with it. The claims are
 * signed, not sealed: anyone holding the token can read them.
 */
export function signToken(prefix: string, claims: object, key: Buffer): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
  return `${prefix}.${payload}.${signature(prefix, payload, key)}`
}

/**
 * The claims of a token made by `signToken` with the same prefix and key, or
 * `null` when it is malformed or its signature does not hold. The claims are
 * whatever JSON was signed: the caller checks their shape.
 */
export function openToken(prefix: string, token: string, key: Buffer): unknown {
  const parts = token.split('.')
  if (parts.length !== 3 || parts[0] !== prefix)
    return null
  const [, payload, signed] = parts as [string, string, string]

  const actual = Buffer.from(signed, 'base64url')
  const wanted = Buffer.from(signature(prefix, payload, key), 'base64url')
  if (actual.length !== wanted.length || !timingSafeEqual(actual, wanted))
    return null

  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  }
  catch {
    return null
  }
}
