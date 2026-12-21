import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterAll, describe, expect, it } from 'vitest'
import type { CaptainResponse } from '../../shared/types/captains'
import { seededPorts } from '../../server/data/sea'
import { deriveSessionKey, signCaptainToken } from '../../server/utils/captain-session'
import type { HostResponse } from '../utils'
import { fetchWithHost } from '../utils'
import { setupApp, TEST_SEA_SECRET } from './setup'
import { hostOf } from './sea'

const migrations = readMigrationFiles({
  migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
})

const saltwick = 'saltwick.leaking.fyi'
const gullhaven = 'gullhaven.leaking.fyi'
const json = { 'content-type': 'application/json' }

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

let visitor = 0
function signOn(host: string, name: string, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/captain', host, { ...json, 'cf-connecting-ip': `192.0.2.${++visitor}`, ...headers }, { method: 'POST', body: JSON.stringify({ name }) })
}

async function captainAt(host: string, cookie?: string) {
  const res = await fetchWithHost('/api/captain', host, cookie ? { cookie } : {})
  return { res, captain: res.status === 200 ? (JSON.parse(res.body) as CaptainResponse).captain : undefined }
}

describe('captains', async () => {
  await setupApp()

  describe('signing on', () => {
    it('shows no captain on a port where nobody signed on, and sets no cookie', async () => {
      const { res, captain } = await captainAt(saltwick)
      expect(res.status).toBe(200)
      expect(captain).toBeNull()
      expect(res.headers['cache-control']).toBe('no-store')
      expect(setCookies(res)).toEqual([])
    })

    it('signs a captain on, docked at the port, with a host-only __Host- cookie', async () => {
      const res = await signOn(saltwick, 'Salty Gull')
      expect(res.status).toBe(201)
      expect(res.headers['cache-control']).toBe('no-store')
      expect(JSON.parse(res.body)).toEqual({
        captain: {
          name: 'Salty Gull',
          coins: 100,
          hold: {},
          holdSize: 20,
          port: 'saltwick',
          voyage: null,
          voyages: 0,
          voyagesPerDay: 12,
          day: new Date().toISOString().slice(0, 10),
        },
      })

      const cookies = setCookies(res)
      expect(cookies).toHaveLength(1)
      const [pair, ...attributes] = cookies[0]!.split('; ')
      expect(pair).toMatch(/^__Host-captain=v2\.[\w-]+\.[\w-]+$/)
      expect(attributes).toEqual(['Max-Age=2592000', 'Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax'])
    })

    it('knows the captain by the cookie on the host that set it, and nowhere else', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Wily Otter'))

      expect((await captainAt(saltwick, cookie)).captain).toMatchObject({ name: 'Wily Otter', port: 'saltwick' })

      // A browser never sends the cookie elsewhere; a copied one is refused.
      for (const port of seededPorts.filter(port => port.id !== 'saltwick')) {
        const { res, captain } = await captainAt(hostOf(port.id), cookie)
        expect(captain).toBeNull()
        expect(setCookies(res), port.id).toEqual(['__Host-captain=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax'])
      }
      expect((await captainAt('leaking.fyi', cookie)).res.status).toBe(404)
    })

    it('never puts the captain in the public quay', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Mossy Walrus'))
      for (let i = 0; i < 2; i++) {
        const res = await fetchWithHost('/', saltwick, { cookie })
        expect(res.status).toBe(200)
        expect(res.body).not.toContain('Mossy Walrus')
        expect(setCookies(res)).toEqual([])
      }
    })

    it('refuses a second captain from a browser that has one here', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Steady Tern'))
      const res = await signOn(saltwick, 'Steady Heron', { cookie })
      expect(res.status).toBe(409)
      expect(setCookies(res)).toEqual([])
    })

    it('signs a separate captain on at another port, which knows nothing of the first', async () => {
      const first = cookieOf(await signOn(saltwick, 'Gusty Puffin'))
      const second = cookieOf(await signOn(gullhaven, 'Gusty Plover'))
      expect((await captainAt(saltwick, first)).captain?.name).toBe('Gusty Puffin')
      expect((await captainAt(gullhaven, second)).captain).toMatchObject({ name: 'Gusty Plover', port: 'gullhaven' })
    })

    it.each([
      ['a typed name', { name: 'Captain Haddock' }],
      ['markup', { name: '<img src=x onerror=alert(1)>' }],
      ['a name in other letters', { name: 'salty gull' }],
      ['no name', {}],
      ['a name that is no string', { name: 42 }],
    ])('refuses %s, and keeps nothing', async (_, body) => {
      const res = await fetchWithHost('/api/captain', saltwick, json, { method: 'POST', body: JSON.stringify(body) })
      expect(res.status).toBe(400)
      expect(setCookies(res)).toEqual([])
      expect(res.body).not.toContain('Haddock')
      expect(res.body).not.toContain('<img')
    })

    it('refuses oversized or unbounded writes before reading JSON', async () => {
      const body = JSON.stringify({ name: 'Salty Gull', padding: 'x'.repeat(8192) })
      const large = await fetchWithHost('/api/captain', saltwick, json, { method: 'POST', body })
      expect(large.status).toBe(413)
      expect(large.headers['set-cookie']).toBeUndefined()
      const stream = await fetchWithHost('/api/captain', gullhaven, { ...json, 'transfer-encoding': 'chunked' }, {
        method: 'POST', body: JSON.stringify({ name: 'Salty Gull' }),
      })
      expect(stream.status).toBe(411)
      expect(stream.headers['set-cookie']).toBeUndefined()
    })

    it('refuses a body that is no JSON', async () => {
      const res = await fetchWithHost('/api/captain', saltwick, json, { method: 'POST', body: '{"name":' })
      expect(res.status).toBe(400)
    })

    it('refuses a sign-on sent by a page of another port', async () => {
      const res = await signOn(saltwick, 'Plucky Seal', { origin: `https://${gullhaven}` })
      expect(res.status).toBe(403)
      expect(setCookies(res)).toEqual([])
      for (const origin of [`http://${saltwick}`, `https://${saltwick}:4000`, 'null'])
        expect((await signOn(saltwick, 'Plucky Seal', { origin })).status).toBe(403)
      expect((await signOn(saltwick, 'Plucky Seal', { origin: `https://${saltwick}` })).status).toBe(201)
    })

    it('signs nobody on at the apex', async () => {
      for (const host of ['leaking.fyi', 'www.leaking.fyi']) {
        const res = await signOn(host, 'Salty Gull')
        expect(res.status).toBe(404)
        expect(setCookies(res)).toEqual([])
      }
    })
  })

  describe('the session cookie', () => {
    const key = deriveSessionKey(TEST_SEA_SECRET)

    async function claimsOf(cookie: string) {
      const [, payload] = cookie.slice(cookie.indexOf('=') + 1).split('.')
      return JSON.parse(Buffer.from(payload!, 'base64url').toString('utf8')) as { captain: string, issuedAt: number }
    }

    it('is read only under its __Host- name on the hosts of the sea', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Tidy Sprat'))
      // The same value under the plain name, as another subdomain could set it.
      const tossed = cookie.replace(/^__Host-captain=/, 'captain=')
      expect((await captainAt(saltwick, tossed)).captain).toBeNull()
    })

    it('refuses a cookie whose signature does not hold', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Wary Kelp'))
      const tampered = `${cookie.slice(0, -2)}${cookie.endsWith('AA') ? 'BB' : 'AA'}`
      const { res, captain } = await captainAt(saltwick, tampered)
      expect(captain).toBeNull()
      expect(setCookies(res)[0]).toMatch(/^__Host-captain=; Max-Age=0/)
    })

    it('refuses a cookie signed with another secret', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Keen Eel'))
      const claims = await claimsOf(cookie)
      const forged = signCaptainToken({ captain: claims.captain, port: 'saltwick', host: saltwick, issuedAt: claims.issuedAt }, deriveSessionKey('another-secret-of-the-sea-for-a-forger'))
      expect((await captainAt(saltwick, `__Host-captain=${forged}`)).captain).toBeNull()
    })

    it('issues the cookie again once it is a day old', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Honest Reef'))
      const claims = await claimsOf(cookie)
      const fresh = await captainAt(saltwick, cookie)
      expect(setCookies(fresh.res)).toEqual([])

      const dayOld = signCaptainToken({ captain: claims.captain, port: 'saltwick', host: saltwick, issuedAt: claims.issuedAt - 24 * 60 * 60 }, key)
      const old = await captainAt(saltwick, `__Host-captain=${dayOld}`)
      expect(old.captain?.name).toBe('Honest Reef')
      expect(setCookies(old.res)).toHaveLength(1)
      expect((await claimsOf(cookieOf(old.res))).issuedAt).toBeGreaterThanOrEqual(claims.issuedAt)
    })

    it('refuses a cookie that names another host than the one it is sent to', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Lucky Mast'))
      const claims = await claimsOf(cookie)
      const elsewhere = signCaptainToken({ captain: claims.captain, port: 'saltwick', host: gullhaven, issuedAt: claims.issuedAt }, key)
      expect((await captainAt(saltwick, `__Host-captain=${elsewhere}`)).captain).toBeNull()
    })
  })

  describe('leaving the sea', () => {
    it('removes the captain and the cookie, for good', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Young Gannet'))
      const res = await fetchWithHost('/api/captain', saltwick, { cookie }, { method: 'DELETE' })
      expect(res.status).toBe(204)
      expect(setCookies(res)).toEqual(['__Host-captain=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax'])

      const after = await captainAt(saltwick, cookie)
      expect(after.captain).toBeNull()
      expect(setCookies(after.res)[0]).toMatch(/^__Host-captain=; Max-Age=0/)
    })

    it('has nobody to remove without a captain', async () => {
      expect((await fetchWithHost('/api/captain', saltwick, {}, { method: 'DELETE' })).status).toBe(404)
    })

    it('refuses a request sent by a page of another port', async () => {
      const cookie = cookieOf(await signOn(saltwick, 'Merry Hull'))
      const res = await fetchWithHost('/api/captain', saltwick, { cookie, origin: `https://${gullhaven}` }, { method: 'DELETE' })
      expect(res.status).toBe(403)
      expect((await captainAt(saltwick, cookie)).captain?.name).toBe('Merry Hull')
    })
  })
})

describe('the database file', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-e2e-'))
  const path = join(dir, 'data', 'leaking.db')
  await setupApp({ runtimeConfig: { database: { path } } })

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('is created and migrated when the server starts, in WAL mode', async () => {
    expect((await fetchWithHost('/healthz', '127.0.0.1')).body).toBe('ok')
    expect(existsSync(path)).toBe(true)
    const db = new Database(path, { readonly: true })
    try {
      expect(db.pragma('journal_mode', { simple: true })).toBe('wal')
      expect(db.prepare('select count(*) as count from __drizzle_migrations').get()).toEqual({ count: migrations.length })
    }
    finally {
      db.close()
    }
  })

  it('keeps the captain who signs on, and nothing of them but the name and the ship', async () => {
    expect((await signOn(saltwick, 'Ashen Rudder')).status).toBe(201)
    const db = new Database(path, { readonly: true })
    try {
      const rows = db.prepare('select * from captains').all() as Record<string, unknown>[]
      expect(rows).toHaveLength(1)
      expect(Object.keys(rows[0]!).sort()).toEqual([
        'bound_for',
        'coins',
        'created_at',
        'day',
        'departed_from',
        'hold',
        'id',
        'last_seen_at',
        'name',
        'port',
        'sailed_from',
        'scored_at',
        'ticket',
        'voyages',
      ])
      expect(rows[0]).toMatchObject({ name: 'Ashen Rudder', coins: 100, hold: '{}', port: 'saltwick', sailed_from: null, voyages: 0, ticket: null, scored_at: null })
    }
    finally {
      db.close()
    }
  })
})

describe('prepared database health', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-e2e-'))
  const path = join(dir, 'missing.db')
  await setupApp({ runtimeConfig: { database: { path, requirePrepared: true } } })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('keeps failing health checks without creating a replacement', async () => {
    for (let attempt = 0; attempt < 2; attempt++)
      expect((await fetchWithHost('/healthz', '127.0.0.1')).status).toBe(503)
    expect(existsSync(path)).toBe(false)
  })
})
