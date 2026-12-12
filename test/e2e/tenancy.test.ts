import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import { describe, expect, it } from 'vitest'
import { fetchWithHost } from '../utils'

describe('tenancy', async () => {
  await setup({
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
  })

  it('serves the apex on the root domain', async () => {
    const res = await fetchWithHost('/', 'leaking.fyi')
    expect(res.status).toBe(200)
    expect(res.body).toContain('apex · leaking.fyi')
  })

  it('serves the apex on www', async () => {
    const res = await fetchWithHost('/', 'www.leaking.fyi')
    expect(res.status).toBe(200)
    expect(res.body).toContain('apex · www.leaking.fyi')
  })

  it('resolves a subdomain to a port', async () => {
    const res = await fetchWithHost('/', 'saltwick.leaking.fyi')
    expect(res.status).toBe(200)
    expect(res.body).toContain('tenant · saltwick.leaking.fyi')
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
