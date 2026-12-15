import { describe, expect, it } from 'vitest'
import type { FoundingTicketClaims } from '../../server/utils/founding-tickets'
import { FOUNDING_TICKET_LIFETIME, signFoundingTicket, verifyFoundingTicket } from '../../server/utils/founding-tickets'
import { harbourMasterCookie, isOfPort, signHarbourMasterToken, verifyHarbourMasterToken } from '../../server/utils/harbour-master-session'
import type { PortRow } from '../../server/database/schema'
import { RETIRED_NAME_REST_MS } from '../../shared/utils/harbour-office'
import { SESSION_MAX_AGE } from '../../server/utils/captain-session'
import { deriveTicketKey, signTicket } from '../../server/utils/docking-tickets'
import { deriveSeaKey } from '../../server/utils/sea-secret'

const secret = 'a-secret-of-the-sea-for-unit-tests-only'
const key = deriveSeaKey(secret, 'founding-ticket')
const now = new Date('2026-12-14T12:00:00.000Z')
const nowSeconds = now.getTime() / 1000
const claims: FoundingTicketClaims = {
  id: '3c1d2b4f-7a52-4e0f-9a8e-0b8f6c1e5a6e',
  port: 'mistholm',
  host: 'mistholm.leaking.fyi',
  expiresAt: nowSeconds + FOUNDING_TICKET_LIFETIME,
}
const at = { host: claims.host, port: claims.port, now }

describe('founding tickets', () => {
  const ticket = signFoundingTicket(claims, key)

  it('read back on the host and port they name, for a minute', () => {
    expect(FOUNDING_TICKET_LIFETIME).toBe(60)
    expect(ticket).toMatch(/^f1\.[\w-]+\.[\w-]+$/)
    expect(verifyFoundingTicket(ticket, key, at)).toEqual({ ok: true, claims })
    expect(verifyFoundingTicket(ticket, key, { ...at, now: new Date((claims.expiresAt - 1) * 1000) }).ok).toBe(true)
  })

  it('are refused once expired', () => {
    expect(verifyFoundingTicket(ticket, key, { ...at, now: new Date(claims.expiresAt * 1000) })).toEqual({ ok: false, reason: 'expired' })
  })

  it('are refused on another host, or for another port', () => {
    expect(verifyFoundingTicket(ticket, key, { ...at, host: 'saltwick.leaking.fyi' })).toEqual({ ok: false, reason: 'elsewhere' })
    expect(verifyFoundingTicket(ticket, key, { ...at, port: 'saltwick' })).toEqual({ ok: false, reason: 'elsewhere' })
  })

  it('are refused when changed, signed with another key, or a docking ticket', () => {
    const [prefix, payload, signature] = ticket.split('.')
    const forged = Buffer.from(JSON.stringify({ ...claims, host: 'saltwick.leaking.fyi' })).toString('base64url')
    expect(verifyFoundingTicket(`${prefix}.${forged}.${signature}`, key, at)).toEqual({ ok: false, reason: 'invalid' })
    expect(verifyFoundingTicket(`${prefix}.${payload}`, key, at)).toEqual({ ok: false, reason: 'invalid' })
    expect(verifyFoundingTicket(signFoundingTicket(claims, deriveSeaKey('another-secret-of-the-sea-entirely-x', 'founding-ticket')), key, at)).toEqual({ ok: false, reason: 'invalid' })
    // Signed with the docking ticket key, and as a docking ticket.
    expect(verifyFoundingTicket(signFoundingTicket(claims, deriveTicketKey(secret)), key, at)).toEqual({ ok: false, reason: 'invalid' })
    const docking = signTicket({ id: claims.id, captain: 'x', from: 'saltwick', host: claims.host, expiresAt: claims.expiresAt }, key)
    expect(verifyFoundingTicket(docking, key, at)).toEqual({ ok: false, reason: 'invalid' })
  })
})

describe('the harbour master\'s cookie', () => {
  const masterKey = deriveSeaKey(secret, 'harbour-master')
  const master = { port: 'mistholm', host: 'mistholm.leaking.fyi', issuedAt: nowSeconds }
  const token = signHarbourMasterToken(master, masterKey)

  it('is named with the __Host- prefix in production, and plainly on *.localhost', () => {
    expect(harbourMasterCookie('mistholm.leaking.fyi')).toEqual({ name: '__Host-harbourmaster', secure: true })
    expect(harbourMasterCookie('mistholm.localhost')).toEqual({ name: 'harbourmaster', secure: false })
  })

  it('reads back on its host and port while it lives', () => {
    expect(verifyHarbourMasterToken(token, masterKey, at)).toEqual(master)
    expect(verifyHarbourMasterToken(token, masterKey, { ...at, now: new Date((nowSeconds + SESSION_MAX_AGE - 1) * 1000) })).toEqual(master)
    expect(verifyHarbourMasterToken(token, masterKey, { ...at, now: new Date((nowSeconds + SESSION_MAX_AGE) * 1000) })).toBeNull()
  })

  it('is refused elsewhere, and with any other key, such as a captain\'s', () => {
    expect(verifyHarbourMasterToken(token, masterKey, { ...at, host: 'gullhaven.leaking.fyi' })).toBeNull()
    expect(verifyHarbourMasterToken(token, masterKey, { ...at, port: 'gullhaven' })).toBeNull()
    expect(verifyHarbourMasterToken(token, deriveSeaKey(secret, 'captain-session'), at)).toBeNull()
    expect(verifyHarbourMasterToken(signHarbourMasterToken(master, deriveSeaKey(secret, 'captain-session')), masterKey, at)).toBeNull()
  })
})

describe('a name that rests', () => {
  const masterKey = deriveSeaKey(secret, 'harbour-master')

  it('rests as long as every cookie of the old port lives, and every ticket', () => {
    expect(RETIRED_NAME_REST_MS).toBeGreaterThanOrEqual(SESSION_MAX_AGE * 1000)
    expect(RETIRED_NAME_REST_MS).toBeGreaterThan(FOUNDING_TICKET_LIFETIME * 1000)
    // A cookie issued as the old port went is refused once its name has rested.
    const master = { port: 'mistholm', host: 'mistholm.leaking.fyi', issuedAt: nowSeconds }
    const rested = new Date(now.getTime() + RETIRED_NAME_REST_MS)
    expect(verifyHarbourMasterToken(signHarbourMasterToken(master, masterKey), masterKey, { ...at, now: rested })).toBeNull()
  })

  it('makes no harbour master of a new port of that name with a cookie of the old one', () => {
    const row = { id: 'mistholm', foundedAt: new Date(now.getTime() + 1500) } as PortRow
    expect(isOfPort({ port: 'mistholm', host: 'mistholm.leaking.fyi', issuedAt: nowSeconds }, row)).toBe(false)
    expect(isOfPort({ port: 'mistholm', host: 'mistholm.leaking.fyi', issuedAt: nowSeconds + 1 }, row)).toBe(true)
    expect(isOfPort({ port: 'mistholm', host: 'mistholm.leaking.fyi', issuedAt: nowSeconds + 2 }, row)).toBe(true)
    expect(isOfPort({ port: 'gullhaven', host: 'mistholm.leaking.fyi', issuedAt: nowSeconds + 2 }, row)).toBe(false)
  })
})
