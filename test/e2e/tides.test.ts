import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { readCanonical, readTideMark, TIDE_PATHS } from '../../server/utils/leaks'
import type { HostLeakReport } from '../../shared/types/leaks'
import { translator } from '../i18n'
import { fetchWithHost } from '../utils'
import { APEX, foundPort } from './harbour'
import { captainAt, hostOf, html, signOn } from './sea'
import { setupApp } from './setup'

async function read(host: string, port: string, headers: Record<string, string> = {}) {
  return Promise.all(TIDE_PATHS.map(async (path) => {
    const res = await fetchWithHost(path, host, { ...html, ...headers })
    expect(res.status, path).toBe(200)
    expect(res.headers['cache-control']).toBe('s-maxage=60, stale-while-revalidate')
    expect(res.headers.vary).toMatch(/host, x-forwarded-proto/i)
    expect(res.headers['set-cookie']).toBeUndefined()
    const mark = readTideMark(path, res.body)
    expect(mark).toMatchObject({ host, port, id: expect.any(String) })
    expect(new Date(mark!.at).toISOString()).toBe(mark!.at)
    return { ...mark!, body: res.body }
  }))
}

async function cacheCheck(host: string) {
  const report: HostLeakReport = JSON.parse((await fetchWithHost('/api/leaks', host)).body)
  const check = report.checks.find(item => item.id === 'cache')!
  expect(check.status, check.detail).toBe('pass')
  return check.detail
}

describe('Tide Report', async () => {
  await setupApp()

  it.each([APEX, 'www.leaking.fyi', 'harbourmaster.leaking.fyi', 'unknown.leaking.fyi'])('denies both paths before cache access on %s', async (host) => {
    for (const path of TIDE_PATHS) {
      const res = await fetchWithHost(path, host, html)
      expect(res.status).toBe(404)
      expect(res.headers['cache-control']).toContain('no-store')
    }
  })

  it('keeps fresh hits apart across ports and across two addresses of one port', async () => {
    const hosts = ['saltwick', 'gullhaven', 'farisle'].map(id => [hostOf(id), id] as const)
    hosts.push(['farisle.leaking.fyi', 'farisle'])
    const results = await Promise.all(hosts.map(async ([host, id]) => {
      const first = await read(host, id)
      expect(await read(host, id, { 'if-none-match': '*' })).toEqual(first)
      return first.map(item => item.id)
    }))
    expect(new Set(results.flat()).size).toBe(8)
  })

  it('shares HTTPS entries with the probe in either order and keeps HTTP separate', async () => {
    for (const probeFirst of [true, false]) {
      const port = probeFirst ? 'calmcove' : 'tidemoor'
      const host = hostOf(port)
      const http = await read(host, port, { 'x-forwarded-proto': 'http' })
      const before = probeFirst ? await cacheCheck(host) : null
      const https = await read(host, port)
      const detail = before ?? await cacheCheck(host)
      for (const entry of https)
        expect(detail).toContain(entry.id)
      for (const entry of http)
        expect(detail).not.toContain(entry.id)
      expect(https[0]!.body).toContain('href="https://leaking.fyi/"')
      expect(http[0]!.body).toContain('href="http://leaking.fyi/"')
      expect(readCanonical(https[0]!.body)).toBe(`https://${host}/tides`)
    }
  })

  it.each(['saltwick.leaking.fyi:8443', 'saltwick.leaking.fyi.'])('compares the live render IDs on %s', async (host) => {
    const ordinary = await read(hostOf('saltwick'), 'saltwick')
    const [page, payload] = await read(host, 'saltwick')
    const report: HostLeakReport = JSON.parse((await fetchWithHost('/api/leaks', host)).body)
    const check = report.checks.find(item => item.id === 'cache')!
    expect(check.status, check.detail).toBe('pass')
    expect(check.tideRenderId).toBe(page!.id)
    expect(check.detail).toContain(payload!.id)
    for (const entry of ordinary)
      expect(check.detail).not.toContain(entry.id)
  })

  it.each(seededPorts)('links to a localized report at $id', async ({ id, public: data }) => {
    const host = hostOf(id)
    expect((await fetchWithHost('/', host, html)).body).toContain('href="/tides"')
    const [page] = await read(host, id)
    expect(page!.body).toContain(`lang="${data.language}"`)
    expect(page!.body).toContain(translator(data.language)('tides.title'))
    expect(readCanonical(page!.body)).toBe(`https://${host}/tides`)
  })

  it('excludes credentials and dashboard settings even on the first render at a founded port', async () => {
    const { host, id, cookie, ticket } = await foundPort({ language: 'fr', flag: '#be185d' })
    const session = await signOn(host)
    const captain = await captainAt(host, session)
    expect(captain).toBeTruthy()
    expect((await fetchWithHost('/', host, html)).body).toContain('href="/tides"')
    const pages = await read(host, id, { cookie: `${session}; ${cookie}`, authorization: 'Bearer visitor' })
    expect(pages[0]!.body).toContain(translator('fr')('tides.title'))
    for (const { body } of pages) {
      for (const privateValue of ['#be185d', 'harbourFee', 'canary-', captain!.name, cookie, session, 'Bearer visitor'])
        expect(body).not.toContain(privateValue)
    }
    expect(await read(host, id)).toEqual(pages)
    for (const path of TIDE_PATHS) {
      const res = await fetchWithHost(`${path}?ticket=${ticket}`, host)
      expect(res.headers.location).toBe(path)
      expect(res.headers['cache-control']).toBe('no-store')
      expect(res.body).not.toContain(ticket)
    }
  })

  it('follows a real expiry through background revalidation and a new warm hit', async () => {
    const host = hostOf('saltwick')
    const start = await read(host, 'saltwick')
    const startIds = start.map(entry => entry.id)
    const expired = await fetchWithHost(`/__test/expire-tides?ids=${startIds.join(',')}`, APEX)
    expect(expired.status).toBe(200)
    expect(JSON.parse(expired.body)).toEqual({ expired: 2, ids: expect.arrayContaining(startIds) })
    const detail = await cacheCheck(host)
    expect(detail).toContain(`Page revalidated ${start[0]!.id}, then hit `)
    expect(detail).toContain(`Payload revalidated ${start[1]!.id}, then hit `)
    const next = await read(host, 'saltwick')
    for (const [index, entry] of next.entries()) {
      expect(entry.id).not.toBe(start[index]!.id)
      expect(detail).toContain(entry.id)
    }
    expect(await read(host, 'saltwick')).toEqual(next)
  })
})
