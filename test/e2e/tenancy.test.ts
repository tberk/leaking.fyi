import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { setupApp } from './setup'
import { hostOf } from './sea'

const html = { accept: 'text/html' }

describe('tenancy', async () => {
  await setupApp()

  describe('host resolution', () => {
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

    it('keeps untrusted forwarding out of the unknown host error page', async () => {
      const res = await fetchWithHost('/', 'nowhere.leaking.fyi', { ...html, 'x-forwarded-host': 'evil.example' })
      expect(res.status).toBe(404)
      expect(res.body).not.toContain('evil.example')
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

  describe('route scopes', () => {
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

  describe('the module\'s own 404s', () => {
    // Scope denial must not echo the ticket in either representation.
    const ticket = 'd1.a-ticket-that-must-not-be-repeated.signature'
    const path = `/dock?ticket=${encodeURIComponent(ticket)}`

    it.each([
      ['the apex, outside the route\'s scope', 'leaking.fyi'],
      ['the operator host, outside the route\'s scope', 'harbourmaster.leaking.fyi'],
      ['an unknown host', 'nowhere.leaking.fyi'],
    ])('keep the query out of the error page on %s', async (_, host) => {
      for (const accept of ['text/html', 'application/json']) {
        const page = await fetchWithHost(path, host, { accept })
        expect(page.status).toBe(404)
        expect(page.headers['cache-control']).toContain('no-store')
        expect(page.body).not.toContain('a-ticket-that-must-not-be-repeated')
      }
    })
  })

  describe('tenant data', () => {
    it('lists public port data and server-built destinations', async () => {
      const res = await fetchWithHost('/api/ports', 'leaking.fyi')
      expect(JSON.parse(res.body)).toEqual(seededPorts.map(port => ({ id: port.id, public: port.public, url: `https://${hostOf(port.id)}/` })))
    })

    it.each(['leaking.fyi', ...seededPorts.map(port => hostOf(port.id))])('keeps every server-only field out of the page on %s', async (host) => {
      const res = await fetchWithHost('/', host)
      expect(res.status).toBe(200)
      for (const port of seededPorts) {
        expect(res.body).not.toContain(port.private.canary)
        expect(res.body).not.toContain('harbourFee')
      }
    })
  })

  describe('caching', () => {
    it('keeps the chart and quays uncached on concurrent requests', async () => {
      const hosts = ['leaking.fyi', ...seededPorts.map(port => hostOf(port.id))]
      await Promise.all(hosts.map(async (host) => {
        const res = await fetchWithHost('/', host)
        expect(res.headers['cache-control']).toContain('no-store')
        expect(res.body).toContain(`data-rendered-host="${host}"`)
      }))
    })
  })
})
