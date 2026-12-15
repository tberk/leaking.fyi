import { describe, expect, it } from 'vitest'
import type { CaptainClaims } from '../../server/utils/captain-session'
import {
  captainCookie,
  deriveSessionKey,
  isLoopbackHost,
  SESSION_MAX_AGE,
  signCaptainToken,
  verifyCaptainToken,
} from '../../server/utils/captain-session'

const key = deriveSessionKey('a-secret-of-the-sea-for-unit-tests-only')
const now = new Date('2026-12-13T12:00:00.000Z')
const nowSeconds = now.getTime() / 1000
const claims: CaptainClaims = {
  captain: '6f1c1c9e-0d7b-4a3e-9d3c-2f0a3b6c1e2d',
  port: 'saltwick',
  host: 'saltwick.leaking.fyi',
  issuedAt: nowSeconds - 60,
}
const expected = { host: claims.host, port: claims.port, now }

/** A token with its payload replaced, and the original signature kept. */
function withPayload(token: string, payload: unknown): string {
  const [version, , signature] = token.split('.')
  return `${version}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${signature}`
}

describe('captainCookie', () => {
  it('uses the __Host- prefix, and Secure with it, on the hosts of the sea', () => {
    expect(captainCookie('saltwick.leaking.fyi')).toEqual({ name: '__Host-captain', secure: true, path: '/' })
    expect(captainCookie('farisle.tberk.com')).toEqual({ name: '__Host-captain', secure: true, path: '/' })
  })

  it('keeps a plain name on *.localhost, which is served over HTTP', () => {
    expect(captainCookie('saltwick.localhost')).toEqual({ name: 'captain', secure: false, path: '/' })
    expect(captainCookie('localhost', '/calmcove')).toEqual({ name: 'captain', secure: false, path: '/calmcove' })
  })

  it('scopes the cookie of a port in the bay to its prefix, with __Secure-, as __Host- needs the root path', () => {
    expect(captainCookie('leaking.fyi', '/calmcove')).toEqual({ name: '__Secure-captain', secure: true, path: '/calmcove' })
  })
})

describe('isLoopbackHost', () => {
  it('knows localhost and its subdomains, and nothing that only ends like them', () => {
    expect(isLoopbackHost('localhost')).toBe(true)
    expect(isLoopbackHost('saltwick.localhost')).toBe(true)
    expect(isLoopbackHost('notlocalhost')).toBe(false)
    expect(isLoopbackHost('localhost.leaking.fyi')).toBe(false)
  })
})

describe('deriveSessionKey', () => {
  it('derives the same 32-byte key from the same secret, and another from another', () => {
    expect(deriveSessionKey('a-secret-of-the-sea-for-unit-tests-only')).toEqual(key)
    expect(key).toHaveLength(32)
    expect(deriveSessionKey('another-secret-of-the-sea-for-unit-tests')).not.toEqual(key)
  })
})

describe('signCaptainToken and verifyCaptainToken', () => {
  const token = signCaptainToken(claims, key)

  it('reads back the claims of a token it signed', () => {
    expect(verifyCaptainToken(token, key, expected)).toEqual(claims)
  })

  it('keeps the token to characters a cookie takes as they are', () => {
    expect(token).toMatch(/^v1\.[\w-]+\.[\w-]+$/)
  })

  it('refuses a token for another host or port', () => {
    expect(verifyCaptainToken(token, key, { ...expected, host: 'gullhaven.leaking.fyi' })).toBeNull()
    expect(verifyCaptainToken(token, key, { ...expected, port: 'gullhaven' })).toBeNull()
  })

  it('tells the places of one host apart: a port in the bay, the apex and another prefix', () => {
    const bayClaims = { ...claims, port: 'calmcove', host: 'leaking.fyi/calmcove' }
    const bayToken = signCaptainToken(bayClaims, key)
    const atBay = { host: 'leaking.fyi/calmcove', port: 'calmcove', now }
    expect(verifyCaptainToken(bayToken, key, atBay)).toEqual(bayClaims)
    expect(verifyCaptainToken(bayToken, key, { ...atBay, host: 'leaking.fyi' })).toBeNull()
    expect(verifyCaptainToken(bayToken, key, { ...atBay, host: 'leaking.fyi/saltwick', port: 'saltwick' })).toBeNull()
    expect(verifyCaptainToken(bayToken, key, { ...atBay, host: 'calmcove.leaking.fyi' })).toBeNull()
    // A port's own cookie, taken into the bay, names another place and port.
    expect(verifyCaptainToken(token, key, atBay)).toBeNull()
  })

  it('refuses a token whose claims were changed', () => {
    expect(verifyCaptainToken(withPayload(token, { ...claims, host: 'gullhaven.leaking.fyi' }), key, { ...expected, host: 'gullhaven.leaking.fyi' })).toBeNull()
    expect(verifyCaptainToken(withPayload(token, { ...claims, captain: 'someone-else' }), key, expected)).toBeNull()
  })

  it('refuses a token signed with another key', () => {
    const forged = signCaptainToken(claims, deriveSessionKey('another-secret-of-the-sea-for-unit-tests'))
    expect(verifyCaptainToken(forged, key, expected)).toBeNull()
  })

  it('refuses a token with its signature cut short or swapped', () => {
    const [version, payload, signature] = token.split('.') as [string, string, string]
    expect(verifyCaptainToken(`${version}.${payload}.${signature.slice(0, 10)}`, key, expected)).toBeNull()
    expect(verifyCaptainToken(`${version}.${payload}.`, key, expected)).toBeNull()
    const other = signCaptainToken({ ...claims, captain: 'someone-else' }, key).split('.')[2]
    expect(verifyCaptainToken(`${version}.${payload}.${other}`, key, expected)).toBeNull()
  })

  it('refuses a token of another version', () => {
    expect(verifyCaptainToken(token.replace(/^v1\./, 'v2.'), key, expected)).toBeNull()
  })

  it('refuses a token as old as a captain may idle, or from the future', () => {
    const old = signCaptainToken({ ...claims, issuedAt: nowSeconds - SESSION_MAX_AGE }, key)
    expect(verifyCaptainToken(old, key, expected)).toBeNull()
    const nearlyOld = signCaptainToken({ ...claims, issuedAt: nowSeconds - SESSION_MAX_AGE + 1 }, key)
    expect(verifyCaptainToken(nearlyOld, key, expected)).not.toBeNull()
    const future = signCaptainToken({ ...claims, issuedAt: nowSeconds + 60 }, key)
    expect(verifyCaptainToken(future, key, expected)).toBeNull()
  })

  it.each([
    ['an empty string', ''],
    ['a bare id', claims.captain],
    ['too many parts', `${token}.extra`],
    ['a payload that is no JSON', `v1.${Buffer.from('not json').toString('base64url')}.x`],
  ])('refuses %s', (_, value) => {
    expect(verifyCaptainToken(value, key, expected)).toBeNull()
  })

  it.each([
    ['an issue time that is no whole number', { ...claims, issuedAt: 1.5 }],
    ['an issue time that is no number', { ...claims, issuedAt: 'yesterday' }],
    ['no captain', { port: claims.port, host: claims.host, issuedAt: claims.issuedAt }],
    ['no claims at all', null],
  ])('refuses a well-signed token with %s', (_, payload) => {
    const token = signCaptainToken(payload as unknown as CaptainClaims, key)
    expect(verifyCaptainToken(token, key, expected)).toBeNull()
  })
})
