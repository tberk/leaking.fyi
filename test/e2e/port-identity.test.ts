import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '@nuxt/test-utils/e2e'
import Database from 'better-sqlite3'
import { afterAll, describe, expect, it } from 'vitest'
import { readCanonical, readOgImage, readSitemapGeneratedAt, readSitemapLocs, readTideMark, TIDE_PATHS } from '../../server/utils/leaks'
import { NORMAL_STOCK } from '../../server/utils/economy'
import type { MarketResponse } from '../../shared/types/market'
import { RETIRED_NAME_REST_MS } from '../../shared/utils/harbour-office'
import { fetchWithHost } from '../utils'
import { APEX, chartPorts, foundPort } from './harbour'
import { captainAt, dock, hostOf, html, json, postTrade, quote, refusalOf, requestTicket, setCookies, signOn, ticketFor, trade } from './sea'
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

  async function publication(language: string) {
    const [page, bootstrap, xml, robots] = await Promise.all([
      fetchWithHost('/', host, html),
      fetchWithHost('/__tenancy', host),
      fetchWithHost('/sitemap.xml', host),
      fetchWithHost('/robots.txt', host),
    ])
    expect(page.status).toBe(200)
    expect(page.body).toContain(`lang="${language}"`)
    expect(readCanonical(page.body)).toBe(`https://${host}/`)
    expect(page.headers['x-robots-tag']).toMatch(/^noindex/)
    expect(JSON.parse(bootstrap.body).site).toMatchObject({ defaultLocale: language, indexable: false })
    expect(robots.headers['cache-control']).toBe('no-store')
    expect(robots.body).toMatch(/^Disallow:\s*\/\s*$/m)
    expect(xml.headers['cache-control']).toContain('no-store')
    expect(readSitemapLocs(xml.body)).toEqual([`https://${host}/`, `https://${host}/tides`])
    const generated = readSitemapGeneratedAt(xml.body)
    expect(generated).toBeTruthy()
    const image = new URL(readOgImage(page.body)!)
    expect(image.origin).toBe(`https://${host}`)
    const path = image.pathname + image.search
    const png = await fetchWithHost(path, host)
    expect(png.status).toBe(200)
    expect(png.headers['content-type']).toBe('image/png')
    expect(png.headers['cache-control']).toBe('no-store')
    expect(png.headers['x-og-cache']).toBe('MISS')
    const warm = await fetchWithHost(path, host)
    expect(warm.headers['cache-control']).toBe('no-store')
    expect(warm.headers['x-og-cache']).toBe('HIT')
    expect(warm.bytes.equals(png.bytes)).toBe(true)
    return { body: page.body, path, generated }
  }

  async function replaceOwner(cookie: string, previousImage: string) {
    const closed = await fetchWithHost('/api/dashboard', host, { cookie }, { method: 'DELETE' })
    expect(closed.status).toBe(200)
    for (const path of ['/', '/sitemap.xml', '/robots.txt', previousImage]) {
      const absent = await fetchWithHost(path, host)
      expect(absent.status, path).toBe(404)
      expect(absent.headers['cache-control'], path).toContain('no-store')
    }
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
    return foundPort({ name: slug, language: 'nl', produces: ['tea', 'timber'] })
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
    const before = await publication('en')
    expect(before.body).toContain(`data-port="${first.id}"`)
    const sender = await signOn(saltwick)
    const bound = await ticketFor(saltwick, sender, first.id)

    const payload = await fetchWithHost('/tides/_payload.json', host)
    expect(readTideMark('/tides/_payload.json', payload.body)?.port).toBe(first.id)
    await fetchWithHost('/__test/lookup/hold', APEX)
    const pendingTides = fetchWithHost('/tides', host, html)
    await fetchWithHost('/__test/lookup/wait', APEX)
    await fetchWithHost('/__test/lookup/hold', APEX)
    const pendingMarket = fetchWithHost('/market', host, { ...html, cookie: captain })
    await fetchWithHost('/__test/lookup/wait', APEX)
    const next = await replaceOwner(first.cookie, before.path).finally(() => fetchWithHost('/__test/lookup/release', APEX))
    expect(next.host).toBe(host)
    expect(next.id).not.toBe(first.id)

    // The pinned API read still recognises the original session, but closure
    // moved the ship. A fresh request sees a new owner and rejects the cookie.
    const relocated = await pendingMarket
    expect(relocated.body).toContain('data-reason="elsewhere"')
    const rejected = await fetchWithHost('/market', host, { ...html, cookie: captain })
    expect(rejected.body).toContain('data-reason="no-captain"')
    for (const page of [relocated, rejected]) {
      expect(page.status).toBe(200)
      expect(page.headers['cache-control']).toBe('no-store')
      expect(page.body).not.toContain('data-market-board')
      expect(page.body).not.toContain('buyTotals')
    }

    const late = await pendingTides
    expect(readTideMark('/tides', late.body)?.port).toBe(first.id)
    for (const path of TIDE_PATHS) {
      const owner = await fetchWithHost(path, host)
      expect(readTideMark(path, owner.body)?.port).toBe(next.id)
      expect(owner.body).not.toContain(first.id)
      expect((await fetchWithHost(path, host)).body).toBe(owner.body)
    }
    expect(late.body).toContain('lang="en"')
    expect((await fetchWithHost('/tides', host, html)).body).toContain('lang="nl"')
    // Same name and flag. Only the durable ID distinguishes the signed images.
    const quay = await publication('nl')
    expect(quay.body).toContain(`data-port="${next.id}"`)
    expect(quay.body).not.toContain(first.id)
    expect(quay.generated).not.toBe(before.generated)
    expect(quay.path).not.toBe(before.path)
    expect((await fetchWithHost(before.path, host)).status).toBe(404)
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
    const replacement = await signOn(host)
    const fresh = await market(replacement)
    expect(fresh.port).toBe(next.id)
    expect(fresh.goods.find(entry => entry.good === 'tea')?.stock).toBe(NORMAL_STOCK.produced / 2)
    expect(fresh.goods.find(entry => entry.good === 'iron')?.stock).toBe(NORMAL_STOCK.other / 2)

    // Another tab signed in on the reused host. Even a matching price and
    // valid new cookie must not let the old page act for the new captain.
    const stale = { 'x-port-id': first.id }
    const read = await fetchWithHost('/api/market', host, { cookie: replacement, ...stale })
    expect(read.status).toBe(409)
    expect(read.body).not.toContain('buyTotals')
    const order = { good: 'iron', side: 'buy', units: 1, total: quote(fresh, 'iron', 'buy', 1) }
    expect((await postTrade(host, replacement, order, stale)).status).toBe(409)
    expect((await requestTicket(host, replacement, 'saltwick', stale)).status).toBe(409)
    for (const [path, body] of [['/api/market/trade', order], ['/api/voyage', { to: 'saltwick' }]] as const) {
      const missing = await fetchWithHost(path, host, { ...json, cookie: replacement }, { method: 'POST', body: JSON.stringify(body) })
      expect(missing.status).toBe(400)
    }
    expect(await market(replacement)).toEqual(fresh)
    expect((await postTrade(host, replacement, order, { 'x-port-id': next.id })).status).toBe(201)
    expect((await requestTicket(host, replacement, 'saltwick', { 'x-port-id': next.id })).status).toBe(201)
  })
})
