import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import type { CaptainResponse, VoyageResponse } from '../../shared/types/captains'
import type { SeaLeakSummary } from '../../shared/types/leaks'
import type { TicketClaims } from '../../server/utils/docking-tickets'
import { deriveTicketKey, signTicket } from '../../server/utils/docking-tickets'
import type { HostResponse } from '../utils'
import { fetchWithHost } from '../utils'
import { setupApp, TEST_SEA_SECRET } from './setup'

const saltwick = 'saltwick.leaking.fyi'
const gullhaven = 'gullhaven.leaking.fyi'
const tidemoor = 'tidemoor.leaking.fyi'
const hostOf = (port: string) => `${port}.leaking.fyi`
const json = { 'content-type': 'application/json' }
const html = { accept: 'text/html' }

function setCookies(res: HostResponse): string[] {
  const header = res.headers['set-cookie']
  return header === undefined ? [] : Array.isArray(header) ? header : [header]
}

/** The `Cookie` header a browser would send back for the session cookie a response set. */
function cookieOf(res: HostResponse): string {
  const [cookie] = setCookies(res)
  expect(cookie).toBeDefined()
  return cookie!.split(';')[0]!
}

let names = 0
const NAMES = ['Salty Gull', 'Wily Otter', 'Mossy Walrus', 'Steady Tern', 'Gusty Puffin', 'Keen Eel', 'Lucky Mast', 'Tidy Sprat']

/** Signs a new captain on at `host`, and returns the cookie of that host. */
async function signOn(host = saltwick, headers: Record<string, string> = {}): Promise<string> {
  const res = await fetchWithHost('/api/captain', host, { ...json, ...headers }, {
    method: 'POST',
    body: JSON.stringify({ name: NAMES[names++ % NAMES.length] }),
  })
  expect(res.status).toBe(201)
  return cookieOf(res)
}

function requestTicket(host: string, cookie: string | null, to: string, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/voyage', host, { ...json, ...(cookie && { cookie }), ...headers }, {
    method: 'POST',
    body: JSON.stringify({ to }),
  })
}

/** Asks `host` for a ticket to `to`, and returns the ticket. */
async function ticketFor(host: string, cookie: string, to: string): Promise<string> {
  const res = await requestTicket(host, cookie, to)
  expect(res.status).toBe(201)
  const { url } = JSON.parse(res.body) as VoyageResponse
  return new URL(url).searchParams.get('ticket')!
}

function dock(host: string, ticket: string, headers: Record<string, string> = {}) {
  return fetchWithHost(`/dock?ticket=${encodeURIComponent(ticket)}`, host, headers)
}

async function captainAt(host: string, cookie: string) {
  const res = await fetchWithHost('/api/captain', host, { cookie })
  return (JSON.parse(res.body) as CaptainResponse).captain
}

/** Sails a captain from `from` to `to`, and returns the cookie the destination set. */
async function voyage(fromCookie: string, from: string, to: string): Promise<string> {
  const res = await dock(hostOf(to), await ticketFor(hostOf(from), fromCookie, to))
  expect(res.status).toBe(303)
  return cookieOf(res)
}

function claimsOf(ticket: string): TicketClaims {
  return JSON.parse(Buffer.from(ticket.split('.')[1]!, 'base64url').toString('utf8')) as TicketClaims
}

describe('sailing between ports', async () => {
  await setupApp()

  it('hands out a ticket for the destination\'s /dock, holding for a minute', async () => {
    const cookie = await signOn()
    const before = Math.floor(Date.now() / 1000)
    const res = await requestTicket(saltwick, cookie, 'gullhaven')
    expect(res.status).toBe(201)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(setCookies(res)).toEqual([])

    const body = JSON.parse(res.body) as VoyageResponse
    const url = new URL(body.url)
    expect(`${url.host}${url.pathname}`).toBe(`${gullhaven}/dock`)
    expect([...url.searchParams.keys()]).toEqual(['ticket'])
    const claims = claimsOf(url.searchParams.get('ticket')!)
    expect(claims).toMatchObject({ from: 'saltwick', host: gullhaven })
    expect(claims.expiresAt - before).toBeGreaterThanOrEqual(59)
    expect(claims.expiresAt - before).toBeLessThanOrEqual(61)
    expect(new Date(body.expiresAt).getTime()).toBe(claims.expiresAt * 1000)
  })

  it('puts the ship at sea as soon as the ticket is issued, and counts the voyage', async () => {
    const cookie = await signOn()
    await ticketFor(saltwick, cookie, 'gullhaven')
    expect(await captainAt(saltwick, cookie)).toMatchObject({
      port: null,
      voyage: { from: 'saltwick', to: 'gullhaven' },
      voyages: 1,
      voyagesPerDay: 12,
      coins: 100,
    })
  })

  it('docks at the destination: its own cookie, the fee charged, and on to the quay without a referrer', async () => {
    const cookie = await signOn()
    const res = await dock(gullhaven, await ticketFor(saltwick, cookie, 'gullhaven'))
    expect(res.status).toBe(303)
    expect(res.headers.location).toBe('/')
    expect(res.headers['referrer-policy']).toBe('no-referrer')
    expect(res.headers['cache-control']).toBe('no-store')

    const cookies = setCookies(res)
    expect(cookies).toHaveLength(1)
    const [pair, ...attributes] = cookies[0]!.split('; ')
    expect(pair).toMatch(/^__Host-captain=v1\.[\w-]+\.[\w-]+$/)
    expect(attributes).toEqual(['Max-Age=2592000', 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'])

    // Gullhaven's fee is 6.
    const docked = cookieOf(res)
    expect(await captainAt(gullhaven, docked)).toMatchObject({ port: 'gullhaven', voyage: null, voyages: 1, coins: 94 })
    // The port the ship left still knows the captain, and sees the ship elsewhere.
    expect(await captainAt(saltwick, cookie)).toMatchObject({ port: 'gullhaven', voyage: null })
    // Each cookie belongs to its own host.
    expect(await captainAt(saltwick, docked)).toBeNull()
    expect(await captainAt(tidemoor, docked)).toBeNull()
  })

  it('never puts the captain in the cached quay of the destination', async () => {
    const cookie = await voyage(await signOn(), 'saltwick', 'tidemoor')
    const name = (await captainAt(tidemoor, cookie))!.name
    const res = await fetchWithHost('/', tidemoor, { cookie })
    expect(res.body).not.toContain(name)
  })

  it('sails on from the destination, and back again', async () => {
    const atGullhaven = await voyage(await signOn(), 'saltwick', 'gullhaven')
    const atTidemoor = await voyage(atGullhaven, 'gullhaven', 'tidemoor')
    const atSaltwick = await voyage(atTidemoor, 'tidemoor', 'saltwick')
    // Fees of 6, 5 and 4.
    expect(await captainAt(saltwick, atSaltwick)).toMatchObject({ port: 'saltwick', voyages: 3, coins: 85 })
  })
})

describe('docking tickets that are refused', async () => {
  await setupApp()

  const key = deriveTicketKey(TEST_SEA_SECRET)

  it('docks a ticket once: a replay is refused, and nothing changes', async () => {
    const ticket = await ticketFor(saltwick, await signOn(), 'gullhaven')
    const first = await dock(gullhaven, ticket)
    expect(first.status).toBe(303)
    const replay = await dock(gullhaven, ticket)
    expect(replay.status).toBe(409)
    expect(replay.headers['referrer-policy']).toBe('no-referrer')
    expect(replay.headers['cache-control']).toBe('no-store')
    expect(setCookies(replay)).toEqual([])
    expect(await captainAt(gullhaven, cookieOf(first))).toMatchObject({ port: 'gullhaven', coins: 94 })
  })

  it('refuses an expired ticket, and the port it left hands out another without counting a voyage', async () => {
    const cookie = await signOn()
    const ticket = await ticketFor(saltwick, cookie, 'gullhaven')
    const expired = signTicket({ ...claimsOf(ticket), expiresAt: Math.floor(Date.now() / 1000) - 1 }, key)

    const res = await dock(gullhaven, expired)
    expect(res.status).toBe(410)
    expect(res.headers['referrer-policy']).toBe('no-referrer')
    expect(setCookies(res)).toEqual([])
    expect(await captainAt(saltwick, cookie)).toMatchObject({ port: null, voyages: 1 })

    const again = await ticketFor(saltwick, cookie, 'gullhaven')
    expect(claimsOf(again).id).not.toBe(claimsOf(ticket).id)
    expect(await captainAt(saltwick, cookie)).toMatchObject({ voyages: 1 })
    // The new ticket replaces the old one, which no longer docks.
    expect((await dock(gullhaven, ticket)).status).toBe(409)
    expect((await dock(gullhaven, again)).status).toBe(303)
  })

  it('says on the page why an expired ticket was refused, and leads back to the port it left', async () => {
    const ticket = await ticketFor(saltwick, await signOn(), 'gullhaven')
    const expired = signTicket({ ...claimsOf(ticket), expiresAt: Math.floor(Date.now() / 1000) - 1 }, key)
    const res = await dock(gullhaven, expired, html)
    expect(res.status).toBe(410)
    expect(res.headers['referrer-policy']).toBe('no-referrer')
    expect(res.body).toContain('The harbour turned the ticket away')
    expect(res.body).toContain('data-reason="expired"')
    expect(res.body).toContain('Back to Saltwick')
  })

  it('refuses a ticket that was tampered with', async () => {
    const cookie = await signOn()
    const ticket = await ticketFor(saltwick, cookie, 'gullhaven')
    const [prefix, , signature] = ticket.split('.')
    const changed = Buffer.from(JSON.stringify({ ...claimsOf(ticket), host: tidemoor })).toString('base64url')
    const res = await dock(tidemoor, `${prefix}.${changed}.${signature}`, html)
    expect(res.status).toBe(400)
    expect(res.body).toContain('data-reason="invalid"')
    expect(setCookies(res)).toEqual([])
    expect(await captainAt(saltwick, cookie)).toMatchObject({ port: null, voyage: { to: 'gullhaven' } })
  })

  it('refuses a ticket signed with another secret', async () => {
    const ticket = await ticketFor(saltwick, await signOn(), 'gullhaven')
    const forged = signTicket(claimsOf(ticket), deriveTicketKey('another-secret-of-the-sea-for-a-forger'))
    expect((await dock(gullhaven, forged)).status).toBe(400)
  })

  it('refuses a ticket used on another host than the one it names', async () => {
    const cookie = await signOn()
    const ticket = await ticketFor(saltwick, cookie, 'gullhaven')
    for (const host of [tidemoor, saltwick]) {
      const res = await dock(host, ticket)
      expect(res.status).toBe(403)
      expect(setCookies(res)).toEqual([])
    }
    // The apex has no /dock at all.
    expect((await dock('leaking.fyi', ticket)).status).toBe(404)
    // The ticket still docks where it was meant to.
    expect((await dock(gullhaven, ticket)).status).toBe(303)
  })

  it.each([
    ['no ticket', '/dock'],
    ['an empty ticket', '/dock?ticket='],
    ['a ticket of markup', `/dock?ticket=${encodeURIComponent('<script>alert(1)</script>')}`],
    ['two tickets', '/dock?ticket=a&ticket=b'],
  ])('refuses %s', async (_, path) => {
    const res = await fetchWithHost(path, gullhaven, html)
    expect(res.status).toBe(400)
    expect(res.body).toContain('data-reason="invalid"')
    expect(res.body).not.toContain('<script>alert(1)</script>')
  })

  it('refuses the ticket of a captain who has left the sea', async () => {
    const cookie = await signOn()
    const ticket = await ticketFor(saltwick, cookie, 'gullhaven')
    expect((await fetchWithHost('/api/captain', saltwick, { cookie }, { method: 'DELETE' })).status).toBe(204)
    expect((await dock(gullhaven, ticket)).status).toBe(410)
  })
})

describe('one ship, one place', async () => {
  await setupApp()

  it('cannot set sail again while at sea, from either port', async () => {
    const cookie = await signOn()
    await ticketFor(saltwick, cookie, 'gullhaven')
    const res = await requestTicket(saltwick, cookie, 'tidemoor')
    expect(res.status).toBe(409)
    expect(await captainAt(saltwick, cookie)).toMatchObject({ voyage: { to: 'gullhaven' }, voyages: 1 })
  })

  it('cannot set sail from the port it left once it docked elsewhere', async () => {
    const cookie = await signOn()
    await voyage(cookie, 'saltwick', 'gullhaven')
    expect((await requestTicket(saltwick, cookie, 'tidemoor')).status).toBe(409)
    expect((await requestTicket(saltwick, cookie, 'gullhaven')).status).toBe(409)
  })

  it('sets sail once when asked twice at the same moment', async () => {
    const cookie = await signOn()
    const results = await Promise.all([
      requestTicket(saltwick, cookie, 'gullhaven'),
      requestTicket(saltwick, cookie, 'tidemoor'),
    ])
    expect(results.map(res => res.status).sort()).toEqual([201, 409])
    expect(await captainAt(saltwick, cookie)).toMatchObject({ voyages: 1, port: null })
  })

  it('docks once when one ticket is presented twice at the same moment', async () => {
    const ticket = await ticketFor(saltwick, await signOn(), 'gullhaven')
    const results = await Promise.all([dock(gullhaven, ticket), dock(gullhaven, ticket)])
    expect(results.map(res => res.status).sort()).toEqual([303, 409])
  })
})

describe('the day\'s voyages', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-e2e-'))
  const path = join(dir, 'leaking.db')
  await setupApp({ runtimeConfig: { database: { path } } })

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('refuses the 13th voyage of a day, and gives them back on the next', async () => {
    let cookies: Record<string, string> = { saltwick: await signOn() }
    let at = 'saltwick'
    for (let i = 0; i < 12; i++) {
      const to = at === 'saltwick' ? 'gullhaven' : 'saltwick'
      cookies = { ...cookies, [to]: await voyage(cookies[at]!, at, to) }
      at = to
    }
    expect(await captainAt(hostOf(at), cookies[at]!)).toMatchObject({ port: 'saltwick', voyages: 12 })

    const thirteenth = await requestTicket(saltwick, cookies.saltwick!, 'gullhaven')
    expect(thirteenth.status).toBe(403)
    expect(await captainAt(saltwick, cookies.saltwick!)).toMatchObject({ port: 'saltwick', voyages: 12 })

    // Yesterday, as far as the database knows: the next request turns the day.
    const db = new Database(path)
    try {
      db.prepare('update captains set day = ?').run('2000-01-01')
    }
    finally {
      db.close()
    }
    expect(await captainAt(saltwick, cookies.saltwick!)).toMatchObject({ voyages: 0, coins: 100 })
    expect((await requestTicket(saltwick, cookies.saltwick!, 'gullhaven')).status).toBe(201)
  })
})

describe('asking for a ticket', async () => {
  await setupApp()

  it.each([
    ['a port that does not exist', { to: 'nowhere' }],
    ['no port', {}],
    ['a port that is no string', { to: ['gullhaven'] }],
  ])('refuses %s', async (_, body) => {
    const cookie = await signOn()
    const res = await fetchWithHost('/api/voyage', saltwick, { ...json, cookie }, { method: 'POST', body: JSON.stringify(body) })
    expect(res.status).toBe(400)
    expect(await captainAt(saltwick, cookie)).toMatchObject({ port: 'saltwick', voyages: 0 })
  })

  it('refuses a voyage to the port the ship is in', async () => {
    expect((await requestTicket(saltwick, await signOn(), 'saltwick')).status).toBe(400)
  })

  it('refuses a host where no captain is signed on', async () => {
    expect((await requestTicket(saltwick, null, 'gullhaven')).status).toBe(401)
  })

  it('refuses a request sent by a page of another port', async () => {
    const cookie = await signOn()
    const res = await requestTicket(saltwick, cookie, 'gullhaven', { origin: `https://${gullhaven}` })
    expect(res.status).toBe(403)
    expect(await captainAt(saltwick, cookie)).toMatchObject({ port: 'saltwick', voyages: 0 })
  })

  it('hands out no ticket on the apex', async () => {
    expect((await requestTicket('leaking.fyi', null, 'gullhaven')).status).toBe(404)
  })

  it('hands out 30 tickets a minute to a captain', async () => {
    const cookie = await signOn()
    await ticketFor(saltwick, cookie, 'gullhaven')
    // Tickets for the voyage under way count no voyage, but they count here.
    for (let i = 1; i < 30; i++)
      await ticketFor(saltwick, cookie, 'gullhaven')
    const refused = await requestTicket(saltwick, cookie, 'gullhaven')
    expect(refused.status).toBe(429)
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
    expect(Number(refused.headers['retry-after'])).toBeLessThanOrEqual(60)
    expect(await captainAt(saltwick, cookie)).toMatchObject({ voyages: 1 })

    // Another captain has tickets of their own.
    expect((await requestTicket(saltwick, await signOn(), 'gullhaven')).status).toBe(201)
  })
})

describe('the sign-on limit', async () => {
  await setupApp()

  it('signs 10 captains on from an address in an hour, and no more', async () => {
    const from = { 'cf-connecting-ip': '203.0.113.7' }
    for (let i = 0; i < 10; i++)
      await signOn(i % 2 ? saltwick : gullhaven, from)
    const res = await fetchWithHost('/api/captain', tidemoor, { ...json, ...from }, {
      method: 'POST',
      body: JSON.stringify({ name: 'Salty Gull' }),
    })
    expect(res.status).toBe(429)
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(3500)
    expect(setCookies(res)).toEqual([])

    // Another address is not held back.
    await signOn(saltwick, { 'cf-connecting-ip': '198.51.100.4' })
  })

  it('does not count requests without an address, such as the leak report\'s, made in-process', async () => {
    for (let i = 0; i < 12; i++)
      await signOn()
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(true)
  })

  it('keeps the ship\'s log passing for a visitor whose address is held back', async () => {
    const res = await fetchWithHost('/api/leaks', saltwick, { 'cf-connecting-ip': '203.0.113.7' })
    const report = JSON.parse(res.body) as { checks: { id: string, status: string }[] }
    expect(report.checks.find(check => check.id === 'cookie')?.status).toBe('pass')
  })
})
