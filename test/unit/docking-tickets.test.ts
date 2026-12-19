import { describe, expect, it } from 'vitest'
import type { TicketClaims } from '../../server/utils/docking-tickets'
import { deriveTicketKey, signTicket, TICKET_LIFETIME, verifyTicket } from '../../server/utils/docking-tickets'
import { signToken } from '../../server/utils/sea-secret'
import { deriveSessionKey, signCaptainToken } from '../../server/utils/captain-session'

const secret = 'a-secret-of-the-sea-for-unit-tests-only'
const key = deriveTicketKey(secret)
const now = new Date('2026-12-13T12:00:00.000Z')
const nowSeconds = now.getTime() / 1000
const claims: TicketClaims = {
  id: '0b8f6c1e-7a52-4e0f-9a8e-3c1d2b4f5a6e',
  captain: '6f1c1c9e-0d7b-4a3e-9d3c-2f0a3b6c1e2d',
  from: 'saltwick',
  to: 'gullhaven',
  host: 'gullhaven.leaking.fyi',
  expiresAt: nowSeconds + TICKET_LIFETIME,
}
const at = { host: claims.host, port: claims.to, now }

describe('docking tickets', () => {
  const ticket = signTicket(claims, key)

  it('holds for a minute', () => {
    expect(TICKET_LIFETIME).toBe(60)
  })

  it('reads back a ticket it signed, on the host it names', () => {
    expect(ticket).toMatch(/^t2\.[\w-]+\.[\w-]+$/)
    expect(verifyTicket(ticket, key, at)).toEqual({ ok: true, claims })
  })

  it('refuses the old format even with a valid signature and matching host', () => {
    const { to: _to, ...legacy } = claims
    expect(verifyTicket(signToken('t1', legacy, key), key, at)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('refuses a ticket on another host or for another owner, and names the port it came from', () => {
    expect(verifyTicket(ticket, key, { ...at, port: 'other-owner' })).toEqual({ ok: false, reason: 'elsewhere', claims })
    expect(verifyTicket(ticket, key, { ...at, host: 'tidemoor.leaking.fyi' })).toEqual({ ok: false, reason: 'elsewhere', claims })
    expect(verifyTicket(ticket, key, { ...at, host: 'leaking.fyi' })).toMatchObject({ ok: false, reason: 'elsewhere' })
    // The host must match exactly, not only end like it.
    expect(verifyTicket(ticket, key, { ...at, host: 'evil-gullhaven.leaking.fyi' })).toMatchObject({ ok: false, reason: 'elsewhere' })
  })

  it('binds a ticket into the bay to its prefix, apart from the apex and the bay\'s subdomain', () => {
    const bay = { ...claims, to: 'calmcove', host: 'leaking.fyi/calmcove' }
    const bayTicket = signTicket(bay, key)
    expect(verifyTicket(bayTicket, key, { ...at, port: bay.to, host: bay.host })).toEqual({ ok: true, claims: bay })
    for (const place of ['leaking.fyi', 'calmcove.leaking.fyi', 'www.leaking.fyi/calmcove', 'leaking.fyi/saltwick'])
      expect(verifyTicket(bayTicket, key, { ...at, port: bay.to, host: place })).toMatchObject({ ok: false, reason: 'elsewhere' })
  })

  it('refuses a ticket from the second it expires', () => {
    const almost = new Date((claims.expiresAt - 1) * 1000)
    expect(verifyTicket(ticket, key, { ...at, now: almost }).ok).toBe(true)
    const expired = new Date(claims.expiresAt * 1000)
    expect(verifyTicket(ticket, key, { ...at, now: expired })).toEqual({ ok: false, reason: 'expired', claims })
  })

  it('refuses a ticket whose claims were changed, before believing any of them', () => {
    const [prefix, , signature] = ticket.split('.')
    for (const changed of [
      { ...claims, host: 'tidemoor.leaking.fyi' },
      { ...claims, expiresAt: claims.expiresAt + 3600 },
      { ...claims, captain: 'someone-else' },
      { ...claims, from: 'tidemoor' },
    ]) {
      const payload = Buffer.from(JSON.stringify(changed)).toString('base64url')
      expect(verifyTicket(`${prefix}.${payload}.${signature}`, key, { ...at, host: changed.host })).toEqual({ ok: false, reason: 'invalid' })
    }
  })

  it('refuses a ticket signed with another secret', () => {
    const forged = signTicket(claims, deriveTicketKey('another-secret-of-the-sea-for-unit-tests'))
    expect(verifyTicket(forged, key, at)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('refuses a session cookie presented as a ticket, signed with the same secret', () => {
    const session = signCaptainToken({ captain: claims.captain, port: 'gullhaven', host: claims.host, issuedAt: nowSeconds }, deriveSessionKey(secret))
    expect(verifyTicket(session, key, at)).toEqual({ ok: false, reason: 'invalid' })
    expect(verifyTicket(session.replace(/^v1\./, 't2.'), key, at)).toEqual({ ok: false, reason: 'invalid' })
  })

  it.each([
    ['an expiry that is no whole number', { ...claims, expiresAt: 1.5 }],
    ['no destination', { ...claims, to: undefined }],
    ['no captain', { ...claims, captain: undefined }],
    ['no id', { ...claims, id: 42 }],
    ['no claims at all', null],
  ])('refuses a well-signed ticket with %s', (_, payload) => {
    expect(verifyTicket(signTicket(payload as unknown as TicketClaims, key), key, at)).toEqual({ ok: false, reason: 'invalid' })
  })

  it.each([
    ['an empty string', ''],
    ['a bare id', claims.id],
    ['markup', '<script>alert(1)</script>'],
  ])('refuses %s', (_, value) => {
    expect(verifyTicket(value, key, at)).toEqual({ ok: false, reason: 'invalid' })
  })
})
