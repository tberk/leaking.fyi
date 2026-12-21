import { setup } from '@nuxt/test-utils/e2e'
import { fetchWithHost, urlWithHost } from 'nuxt-tenancy/test-utils/e2e'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readCanonical, readOgImage, readSitemapLocs, readTideMark } from '../../server/utils/leaks'
import type { HostLeakReport } from '../../shared/types/leaks'
import { captainAt, cookieOf, signOn } from './sea'
import { TEST_SEA_SECRET } from './setup'

describe('development origins and host simulation', async () => {
  // Test Utils starts Nitro both in the fixture and in the dev server child.
  beforeAll(() => {
    vi.stubEnv('NUXT_DATABASE_PATH', ':memory:')
    vi.stubEnv('NUXT_LEAK_RUNS_DIR', ':memory:')
    vi.stubEnv('NUXT_SEA_SECRET', TEST_SEA_SECRET)
  })
  afterAll(() => vi.unstubAllEnvs())
  await setup({ dev: true })

  it('keeps localhost without a port when the request omits it', async () => {
    const page = await fetchWithHost('/', 'localhost')
    expect(new URL(readOgImage(page.body)!).origin).toBe('http://localhost')
    const xml = await fetchWithHost('/sitemap.xml', 'localhost')
    expect(xml.status).toBe(200)
    expect(readSitemapLocs(xml.body)).toContain('http://localhost/')
  })

  it('distinguishes preview links from the canonical apex on the real dev port', async () => {
    const apex = new URL(urlWithHost('/', 'localhost'))
    for (const host of [apex.host, `www.${apex.host}`]) {
      const page = await fetchWithHost('/', host)
      expect(readCanonical(page.body)).toBe(apex.href)
      const image = new URL(readOgImage(page.body)!)
      expect(image.host).toBe(host)
      expect((await fetchWithHost(image.pathname, host)).headers['content-type']).toBe('image/png')
      for (const suffix of ['', '?canonical']) {
        const xml = await fetchWithHost(`/sitemap.xml${suffix}`, host)
        expect(xml.status).toBe(200)
        expect(xml.headers['cache-control']).toContain('no-store')
        expect(readSitemapLocs(xml.body).sort()).toEqual(['/', '/captains', '/found', '/how-it-works', '/leaks'].map(path => `http://${suffix ? apex.host : host}${path}`))
      }
      const report = JSON.parse((await fetchWithHost('/api/leaks', host)).body) as HostLeakReport
      expect(report.checks.filter(check => check.status !== 'pass')).toEqual([])
    }
  }, 30_000)

  it('isolates simulated owners on localhost, denies simulated XML and clears the override', async () => {
    const apex = new URL(urlWithHost('/', 'localhost'))
    async function simulate(port: string, language: string) {
      const cookie = cookieOf(await fetchWithHost(`/__tenancy/override?host=${port}.localhost`, apex.host))
      const headers = { cookie }
      const page = await fetchWithHost('/tides', apex.host, { headers })
      expect(page.status).toBe(200)
      expect(page.body).toContain(`lang="${language}"`)
      expect(readCanonical(page.body)).toBe(`${apex.origin}/tides`)
      const mark = readTideMark('/tides', page.body)
      expect(mark?.port).toBe(port)
      expect((await fetchWithHost('/sitemap.xml', apex.host, { headers })).status).toBe(404)
      return { id: mark!.id, cookie }
    }
    const first = await simulate('saltwick', 'en')
    const session = await signOn(apex.host, { cookie: first.cookie })
    const market = await fetchWithHost('/market', apex.host, { headers: { cookie: `${first.cookie}; ${session}` } })
    expect(market.body).toContain('data-market-board')
    const second = await simulate('gullhaven', 'nl')
    expect(second.id).not.toBe(first.id)
    expect(await captainAt(apex.host, `${second.cookie}; ${session}`)).toBeNull()
    const again = await simulate('saltwick', 'en')
    expect(again.id).toBe(first.id)
    const cleared = await fetchWithHost('/__tenancy/override?clear', apex.host, { headers: { cookie: again.cookie } })
    expect(cleared.headers['set-cookie']?.[0]).toContain('Max-Age=0')
    expect((await fetchWithHost('/tides', apex.host)).status).toBe(404)
  }, 30_000)
})
