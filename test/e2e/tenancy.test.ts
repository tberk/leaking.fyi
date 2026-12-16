import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { setupApp } from './setup'
import { hostOf } from './sea'

const html = { accept: 'text/html' }

describe('tenancy', async () => {
  await setupApp()

  it('serves the sea chart on the root domain', async () => {
    const res = await fetchWithHost('/', 'leaking.fyi')
    expect(res.status).toBe(200)
    expect(res.body).toContain('Every ship leaks. No port does.')
    for (const port of seededPorts)
      expect(res.body).toContain(`data-port-link="${port.id}"`)
  })

  it('serves the sea chart on www', async () => {
    const res = await fetchWithHost('/', 'www.leaking.fyi')
    expect(res.status).toBe(200)
    expect(res.body).toContain('Every ship leaks. No port does.')
  })

  it.each(seededPorts.map(port => [port.id, port.public.name]))('serves the quay of %s on its subdomain', async (id, name) => {
    const res = await fetchWithHost('/', hostOf(id))
    expect(res.status).toBe(200)
    expect(res.body).toContain(`<title>${name} · leaking.fyi</title>`)
    expect(res.body).toMatch(new RegExp(`<html[^>]* data-port="${id}"`))
  })

  it('turns away a subdomain that is no port as uncharted waters', async () => {
    const res = await fetchWithHost('/', 'nowhere.leaking.fyi', html)
    expect(res.status).toBe(404)
    expect(res.body).toContain('Uncharted waters')
    expect(res.body).toContain('No port has been founded at nowhere.leaking.fyi.')
  })

  it.each(['nowhere.leaking.fyi', 'far.nowhere.leaking.fyi'])('leads from uncharted waters at %s back to the chart of its root domain', async (host) => {
    const res = await fetchWithHost('/', host, html)
    expect(res.status).toBe(404)
    expect(res.body).toContain('href="https://leaking.fyi/"')
  })

  it('leads nowhere from a host under no root domain', async () => {
    const res = await fetchWithHost('/', 'example.com', html)
    expect(res.status).toBe(404)
    expect(res.body).not.toContain('href="https://leaking.fyi/"')
  })

  it('answers a host outside the root domains with a 404', async () => {
    const res = await fetchWithHost('/', 'example.com')
    expect(res.status).toBe(404)
  })

  it('answers the health check on a host that is no port', async () => {
    const res = await fetchWithHost('/healthz', '127.0.0.1')
    expect(res.status).toBe(200)
    expect(res.body).toBe('ok')
  })
})

describe('route scopes', async () => {
  await setupApp()

  it('serves /leaks on the apex only', async () => {
    expect((await fetchWithHost('/leaks', 'leaking.fyi', html)).status).toBe(200)
    expect((await fetchWithHost('/leaks', 'www.leaking.fyi', html)).status).toBe(200)
    expect((await fetchWithHost('/leaks', 'saltwick.leaking.fyi', html)).status).toBe(404)
  })

  it('serves the leak runs of the sea on the apex only', async () => {
    expect((await fetchWithHost('/api/leaks/sea', 'leaking.fyi')).status).toBe(200)
    expect((await fetchWithHost('/api/leaks/sea', 'saltwick.leaking.fyi')).status).toBe(404)
  })
})

describe('the module\'s own 404s', async () => {
  await setupApp()

  // A ticket taken to a host that has no `/dock` never reaches the app, which
  // could redirect it away: the module answers, and its error page must not
  // repeat it in its text or its payload. Nitro's JSON error, which only the
  // client that sent the URL is answered with, still names it.
  const ticket = 'd1.a-ticket-that-must-not-be-repeated.signature'
  const path = `/dock?ticket=${encodeURIComponent(ticket)}`

  it.each([
    ['the apex, outside the route\'s scope', 'leaking.fyi'],
    ['the operator host, outside the route\'s scope', 'harbourmaster.leaking.fyi'],
    ['an unknown host', 'nowhere.leaking.fyi'],
  ])('keep the query out of the error page on %s', async (_, host) => {
    const page = await fetchWithHost(path, host, html)
    expect(page.status).toBe(404)
    expect(page.body).not.toContain('a-ticket-that-must-not-be-repeated')
  })
})

describe('tenant data', async () => {
  await setupApp()

  it('lists the public part of every port, and nothing else', async () => {
    const res = await fetchWithHost('/api/ports', 'leaking.fyi')
    expect(JSON.parse(res.body)).toEqual(seededPorts.map(port => ({ id: port.id, public: port.public })))
  })

  it.each(['leaking.fyi', ...seededPorts.map(port => hostOf(port.id))])('keeps every server-only field out of the page on %s', async (host) => {
    const res = await fetchWithHost('/', host)
    expect(res.status).toBe(200)
    for (const port of seededPorts) {
      expect(res.body).not.toContain(port.canary)
      expect(res.body).not.toContain('harbourFee')
    }
  })
})

describe('caching', async () => {
  await setupApp()

  it('keeps a cache entry of / per host', async () => {
    const hosts = ['leaking.fyi', ...seededPorts.map(port => hostOf(port.id))]
    // Twice in turn, so every host after the first is requested right after
    // another host's page was cached.
    for (let round = 0; round < 2; round++) {
      for (const host of hosts) {
        const res = await fetchWithHost('/', host)
        expect(res.headers.vary).toMatch(/\bhost\b/i)
        expect(res.body).toContain(`data-rendered-host="${host}"`)
      }
    }
  })

  it('keeps a cache entry of / per scheme, as the proxy names it', async () => {
    const host = hostOf('saltwick')
    const renderedAt = async (headers: Record<string, string>) => {
      const res = await fetchWithHost('/', host, headers)
      expect(res.status).toBe(200)
      expect(res.headers.vary).toMatch(/\bhost\b/i)
      expect(res.headers.vary).toMatch(/\bx-forwarded-proto\b/i)
      return /data-rendered-at="([^"]+)"/.exec(res.body)![1]
    }
    const plain = await renderedAt({})
    const secure = await renderedAt({ 'x-forwarded-proto': 'https' })
    // A page rendered for a request over plain HTTP, such as one made
    // in-process, is never handed to a visitor over HTTPS.
    expect(secure).not.toBe(plain)
    expect(await renderedAt({ 'x-forwarded-proto': 'https' })).toBe(secure)
    expect(await renderedAt({})).toBe(plain)
    expect(await renderedAt({ 'x-forwarded-proto': 'http' })).toBe(plain)
  })
})
