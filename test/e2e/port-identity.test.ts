import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '@nuxt/test-utils/e2e'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import { readOgImage } from '../../server/utils/leaks'
import { NORMAL_STOCK } from '../../server/utils/economy'
import type { MarketResponse } from '../../shared/types/market'
import { RETIRED_NAME_REST_MS } from '../../shared/utils/harbour-office'
import { fetchWithHost } from '../utils'
import { APEX, chartPorts, foundPort } from './harbour'
import { captainAt, dock, hostOf, html, refusalOf, requestTicket, setCookies, signOn, ticketFor, trade } from './sea'
import { setupApp } from './setup'

describe('a new owner at the same hostname', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-identity-'))
  const path = join(dir, 'ports.db')
  await setupApp({ build: 'tasks', runtimeConfig: { database: { path } } })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  const slug = 'mistholm'
  const host = hostOf(slug)
  const local = `${slug}.localhost`
  const saltwick = hostOf('saltwick')

  async function market(cookie: string): Promise<MarketResponse> {
    const res = await fetchWithHost('/api/market', host, { cookie })
    expect(res.status).toBe(200)
    return JSON.parse(res.body) as MarketResponse
  }

  async function replaceOwner(cookie: string) {
    const closed = await fetchWithHost('/api/dashboard', host, { cookie }, { method: 'DELETE' })
    expect(closed.status).toBe(200)
    expect((await fetchWithHost('/', host, html)).status).toBe(404)
    const status = JSON.parse((await fetchWithHost('/api/harbour-office', APEX)).body)
    expect(status.retired).toEqual([slug])

    // Advance only the reservation clock. Old cookies, tickets and cached
    // prices are still live, so expiration cannot hide a missing ID check.
    const db = new Database(path)
    try {
      expect(db.prepare('UPDATE retired_port_names SET expires_at = expires_at - ? WHERE slug = ?').run(RETIRED_NAME_REST_MS, slug).changes).toBe(1)
    }
    finally {
      db.close()
    }
    return foundPort({ name: slug, produces: ['tea', 'timber'] })
  }

  it('keeps identity, links and stock through restart, then isolates the next founding even from a late cache fill', async () => {
    const first = await foundPort({ name: slug })
    const captain = await signOn(host)
    const { market: traded } = await trade(host, captain, 'iron', 'buy', 2)
    expect(traded.ledger[0]?.port).toBe(first.id)
    await startServer()

    expect(await market(captain)).toEqual(traded)
    expect((await chartPorts()).at(-1)).toMatchObject({ id: first.id, public: { slug, name: 'Mistholm' } })
    for (const [root, url] of [[APEX, `https://${host}/`], ['localhost:3000', `http://${local}:3000/`]] as const) {
      const chart = (await fetchWithHost('/', root, html)).body
      expect(chart).toContain(`href="${url}"`)
      expect(chart).toContain(`data-chart-port="${first.id}"`)
    }
    const before = await fetchWithHost('/', host, html)
    expect(before.body).toContain(`data-port="${first.id}"`)
    const image = readOgImage(before.body)
    expect(image).toBeTruthy()
    expect((await fetchWithHost('/_payload.json', APEX)).body).toContain(first.id)
    // The quay payload holds only today's event. Its tenant is in the HTML.
    expect((await fetchWithHost('/_payload.json', host)).status).toBe(200)
    const sender = await signOn(saltwick)
    const bound = await ticketFor(saltwick, sender, first.id)

    await fetchWithHost('/__test/lookup/hold', APEX)
    // The local request reads the old row. Close and re-found via the
    // other root while the resolver is still holding that snapshot.
    const pending = fetchWithHost('/', local, html)
    await fetchWithHost('/__test/lookup/wait', APEX)
    const next = await replaceOwner(first.cookie).finally(() => fetchWithHost('/__test/lookup/release', APEX))
    expect(next.host).toBe(host)
    expect(next.id).not.toBe(first.id)

    expect((await pending).body).toContain(`data-port="${first.id}"`)
    for (const target of [local, host]) {
      const quay = await fetchWithHost('/', target, { ...html, 'x-port-id': first.id })
      expect(quay.body).toContain(`data-port="${next.id}"`)
      expect(quay.body).not.toContain(first.id)
      if (target === host) {
        expect(readOgImage(quay.body)).toBeTruthy()
        expect(readOgImage(quay.body)).not.toBe(image)
      }
      expect((await fetchWithHost('/', target, html)).body).toBe(quay.body)
    }

    for (const target of [APEX, host]) {
      const payload = await fetchWithHost('/_payload.json', target)
      expect(payload.status).toBe(200)
      if (target === APEX)
        expect(payload.body).toContain(next.id)
      expect(payload.body).not.toContain(first.id)
    }

    expect(await captainAt(host, captain)).toBeNull()
    expect((await fetchWithHost('/api/dashboard', host, { cookie: first.cookie }, { method: 'DELETE' })).status).toBe(403)
    const office = await fetchWithHost(`/harbour-master?ticket=${first.ticket}`, host)
    expect(office.headers.location).toBe('/turned-away?reason=elsewhere&kind=founding')
    expect(setCookies(office)).toEqual([])
    expect(refusalOf(await dock(host, bound)).reason).toBe('elsewhere')
    for (const to of [slug, first.id])
      expect((await requestTicket(saltwick, sender, to)).status).toBe(400)
    expect(await captainAt(saltwick, sender)).toMatchObject({ port: 'saltwick', voyages: 0 })

    const dashboard = await fetchWithHost('/api/dashboard', host, { cookie: next.cookie })
    expect(JSON.parse(dashboard.body)).toMatchObject({
      port: { id: next.id, name: 'Mistholm' },
      ledger: { count: 0, entries: [] },
      fees: { earned: 0, dockings: 0 },
    })
    const restock = await fetchWithHost('/__test/tasks/market:restock', APEX)
    const { restocked } = JSON.parse(restock.body).result
    expect(restocked).toContain(next.id)
    expect(restocked).not.toContain(first.id)
    const fresh = await market(await signOn(host))
    expect(fresh.port).toBe(next.id)
    expect(fresh.goods.find(entry => entry.good === 'tea')?.stock).toBe(NORMAL_STOCK.produced / 2)
    expect(fresh.goods.find(entry => entry.good === 'iron')?.stock).toBe(NORMAL_STOCK.other / 2)
  })
})
