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
})
