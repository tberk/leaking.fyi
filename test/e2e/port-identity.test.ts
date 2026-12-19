import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '@nuxt/test-utils/e2e'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import { readOgImage, readTideMark, TIDE_PATHS } from '../../server/utils/leaks'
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

  it('omits an unavailable address and refuses the voyage before spending it', async () => {
    const destination = await foundPort({ name: 'mistbay' })
    const cookie = await signOn(saltwick)
    // Model an existing row whose address became reserved in a later build.
    const db = new Database(path)
    try {
      db.prepare('UPDATE ports SET slug = ? WHERE id = ?').run('wrenworth', destination.id)
      expect((await chartPorts()).some(port => port.id === destination.id)).toBe(false)
      const res = await requestTicket(saltwick, cookie, destination.id)
      expect(res.status).toBe(400)
      expect(await captainAt(saltwick, cookie)).toMatchObject({ port: 'saltwick', voyages: 0, voyage: null })
    }
    finally {
      db.prepare('UPDATE ports SET slug = ? WHERE id = ?').run(destination.slug, destination.id)
      db.close()
    }
  })

  it('keeps identity, links and stock through restart, then isolates the next founding even from a late cache fill', async () => {
    const first = await foundPort({ name: slug })
    const captain = await signOn(host)
    const { market: traded } = await trade(host, captain, 'iron', 'buy', 2)
    expect(traded.ledger[0]?.port).toBe(first.id)
    await startServer()

    expect(await market(captain)).toEqual(traded)
    expect((await chartPorts()).at(-1)).toMatchObject({ id: first.id, public: { slug, name: 'Mistholm' } })
    const chart = (await fetchWithHost('/', APEX, html)).body
    expect(chart).toContain(`href="https://${host}/"`)
    expect(chart).toContain(`data-chart-port="${first.id}"`)
    const before = await fetchWithHost('/', host, html)
    expect(before.body).toContain(`data-port="${first.id}"`)
    const image = readOgImage(before.body)
    expect(image).toBeTruthy()
    const sender = await signOn(saltwick)
    const bound = await ticketFor(saltwick, sender, first.id)

    const payload = await fetchWithHost('/tides/_payload.json', host)
    expect(readTideMark('/tides/_payload.json', payload.body)?.port).toBe(first.id)
    await fetchWithHost('/__test/lookup/hold', APEX)
    const pending = fetchWithHost('/tides', host, html)
    await fetchWithHost('/__test/lookup/wait', APEX)
    const next = await replaceOwner(first.cookie).finally(() => fetchWithHost('/__test/lookup/release', APEX))
    expect(next.host).toBe(host)
    expect(next.id).not.toBe(first.id)

    const late = await pending
    expect(readTideMark('/tides', late.body)?.port).toBe(first.id)
    for (const path of TIDE_PATHS) {
      const owner = await fetchWithHost(path, host)
      expect(readTideMark(path, owner.body)?.port).toBe(next.id)
      expect(owner.body).not.toContain(first.id)
      expect((await fetchWithHost(path, host)).body).toBe(owner.body)
    }
    const quay = await fetchWithHost('/', host, html)
    expect(quay.body).toContain(`data-port="${next.id}"`)
    expect(quay.body).not.toContain(first.id)
    expect(readOgImage(quay.body)).toBeTruthy()
    expect(readOgImage(quay.body)).not.toBe(image)
    const updated = await fetchWithHost('/', APEX, html)
    expect(updated.body).toContain(next.id)
    expect(updated.body).not.toContain(first.id)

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
