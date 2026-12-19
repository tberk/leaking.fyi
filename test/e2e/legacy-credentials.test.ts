import { describe, expect, it } from 'vitest'
import type { SeaKeyPurpose } from '../../server/utils/sea-secret'
import { deriveSeaKey, signToken } from '../../server/utils/sea-secret'
import { fetchWithHost } from '../utils'
import { foundPort } from './harbour'
import { captainAt, dock, hostOf, refusalOf, setCookies, signOn, ticketFor } from './sea'
import { setupApp, TEST_SEA_SECRET } from './setup'

// Re-sign live claims with their former format and the same deployment secret.
// Expiry, a reset database or a bad signature must not be what protects the port.
function legacy(token: string, version: string, purpose: SeaKeyPurpose, changes = {}) {
  const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'))
  return signToken(version, { ...claims, ...changes }, deriveSeaKey(TEST_SEA_SECRET, purpose))
}

describe('credentials from the previous release', async () => {
  await setupApp()

  it('requires fresh captain sessions, including at Calmcove', async () => {
    for (const host of [hostOf('saltwick'), hostOf('calmcove')]) {
      const current = await signOn(host)
      const old = legacy(current, 'v1', 'captain-session')
      expect(await captainAt(host, `__Host-captain=${old}`)).toBeNull()
      const pathCookie = legacy(current, 'v1', 'captain-session', { host: 'leaking.fyi/calmcove' })
      expect(await captainAt(host, `__Secure-captain=${pathCookie}`)).toBeNull()
      expect(await captainAt(host, current)).toBeTruthy()
    }
  })

  it('refuses both earlier docking formats without consuming the current ticket', async () => {
    const source = hostOf('saltwick')
    const host = hostOf('calmcove')
    const ticket = await ticketFor(source, await signOn(source), 'calmcove')
    for (const old of [
      legacy(ticket, 't1', 'docking-ticket', { host: 'leaking.fyi/calmcove', to: undefined }),
      legacy(ticket, 't2', 'docking-ticket'),
    ]) {
      expect(refusalOf(await dock(host, old)).reason).toBe('invalid')
      expect((await fetchWithHost(`/calmcove/dock?ticket=${old}`, 'leaking.fyi')).status).toBe(404)
    }
    expect((await dock(host, ticket)).headers.location).toBe('/')
  })

  it('refuses old harbour master cookies and founding tickets even with a matching ID', async () => {
    const { host, cookie, ticket } = await foundPort()
    const old = legacy(cookie, 'h1', 'harbour-master')
    const dashboard = await fetchWithHost('/api/dashboard', host, { cookie: `__Host-harbourmaster=${old}` })
    expect(dashboard.status).toBe(403)
    const previous = legacy(ticket, 'f1', 'founding-ticket')
    const office = await fetchWithHost(`/harbour-master?ticket=${previous}`, host)
    expect(office.headers.location).toBe('/turned-away?reason=invalid&kind=founding')
    expect(setCookies(office)).toEqual([])
    expect((await fetchWithHost('/api/dashboard', host, { cookie })).status).toBe(200)
  })
})
