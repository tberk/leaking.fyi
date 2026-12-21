import type { PublicTenant } from '#tenancy'
import { describe, expect, it } from 'vitest'
import type { CaptainResponse } from '../../shared/types/captains'
import type { FoundingRequest, FoundingResponse, HarbourMasterResponse, HarbourOfficeStatus } from '../../shared/types/harbour-office'
import type { HostLeakReport } from '../../shared/types/leaks'
import type { MarketResponse } from '../../shared/types/market'
import { FOUNDED_PORTS_LIMIT, freeAnchorages } from '../../shared/utils/harbour-office'
import { PORT_NAME_HEADS, PORT_NAME_TAILS } from '../../shared/utils/port-names'
import { dayMarket, sellPrice } from '../../server/utils/economy'
import { deriveSeaKey } from '../../server/utils/sea-secret'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { captainAt, cookieOf, hostOf, html, json, setCookies, signOn, trade, voyage } from './sea'
import { setupApp, TEST_SEA_SECRET, TEST_SEED_DAY } from './setup'
import { inHtml, translator } from '../i18n'

const APEX = 'leaking.fyi'
const NAMES = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail))

async function ports(): Promise<PublicTenant[]> {
  return JSON.parse((await fetchWithHost('/api/ports', APEX)).body) as PublicTenant[]
}

async function officeStatus(): Promise<HarbourOfficeStatus> {
  const res = await fetchWithHost('/api/harbour-office', APEX)
  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  return JSON.parse(res.body) as HarbourOfficeStatus
}

/** A founding of a free name at a free spot, with any field changed. */
async function aFounding(change: Partial<FoundingRequest> = {}): Promise<FoundingRequest> {
  const sea = await ports()
  const seeded = sea.filter(port => !port.public.founded).map(port => port.public.chart)
  const founded = sea.filter(port => port.public.founded).map(port => port.public.chart)
  return {
    name: NAMES.find(name => !sea.some(port => port.public.slug === name) && !used.has(name))!,
    chart: freeAnchorages(seeded, founded)[0]!,
    produces: ['wool', 'iron'],
    wants: ['salt', 'fish'],
    flag: '#0e7490',
    language: 'nl',
    fee: 3,
    ...change,
  }
}

/** Names asked for in this suite, founded or not, so a test never reuses one by chance. */
const used = new Set<string>()

function requestFounding(founding: FoundingRequest | Record<string, unknown>, headers: Record<string, string> = {}, host = APEX) {
  if (typeof founding.name === 'string')
    used.add(founding.name)
  return fetchWithHost('/api/harbour-office', host, { ...json, ...headers }, { method: 'POST', body: JSON.stringify(founding) })
}

/** Founds a port, and returns the office's answer and the founding ticket. */
async function found(founding: FoundingRequest, headers: Record<string, string> = {}) {
  const res = await requestFounding(founding, headers)
  expect(res.status).toBe(201)
  const answer = JSON.parse(res.body) as FoundingResponse
  return { answer, ticket: new URL(answer.url).searchParams.get('ticket')! }
}

function takeOffice(host: string, ticket: string) {
  return fetchWithHost(`/harbour-master?ticket=${encodeURIComponent(ticket)}`, host)
}

async function isHarbourMaster(host: string, cookie?: string): Promise<boolean> {
  const res = await fetchWithHost('/api/harbour-master', host, cookie ? { cookie } : {})
  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  return (JSON.parse(res.body) as HarbourMasterResponse).harbourMaster
}

function refusalOf(res: { status: number, body: string }) {
  return (JSON.parse(res.body) as { data?: { reason?: string } }).data?.reason
}

describe('founding a port', async () => {
  await setupApp()

  let port: string
  let slug: string
  let host: string
  let ticket: string

  it('opens the harbour office on the apex, with no port founded yet', async () => {
    expect(await officeStatus()).toEqual({ closed: null, founded: 0, limit: FOUNDED_PORTS_LIMIT, retired: [] })
    const page = await fetchWithHost('/found', APEX, html)
    expect(page.status).toBe(200)
    expect(page.body).toContain('The harbour office')
    expect(page.body).toContain('data-testid="harbour-office"')
  })

  it('refuses a founding when the directory refuses its destination', async () => {
    const res = await requestFounding(await aFounding({ name: 'wrenworth' }), { 'cf-connecting-ip': '203.0.113.7' })
    expect(res.status).toBe(503)
    expect(JSON.parse(res.body)).not.toHaveProperty('port')
    expect((await officeStatus()).founded).toBe(0)
    expect(await ports()).toHaveLength(seededPorts.length)
  })

  it('founds a port whose host was uncharted waters a moment before, and finds it at once', async () => {
    const founding = await aFounding()
    slug = founding.name
    host = hostOf(slug)
    await fetchWithHost('/', APEX, html)
    expect((await fetchWithHost('/__tenancy', `${slug}.localhost`)).status).toBe(404)
    // The lookup resolver caches "no port here" for this host.
    expect((await fetchWithHost('/', host, html)).status).toBe(404)
    expect((await fetchWithHost('/', host, html)).status).toBe(404)

    const founded = await found(founding)
    ticket = founded.ticket
    port = founded.answer.port.id
    expect(port).not.toBe(slug)
    expect(founded.answer.port).toEqual({
      id: port,
      public: { slug, name: slug.charAt(0).toUpperCase() + slug.slice(1), flag: '#0e7490', chart: founding.chart, produces: ['wool', 'iron'], language: 'nl', founded: true },
    })
    const url = new URL(founded.answer.url)
    expect(`${url.host}${url.pathname}`).toBe(`${host}/harbour-master`)

    // `invalidateTenantLookup()` dropped the cached answer: the next request finds the port.
    const quay = await fetchWithHost('/', host, html)
    expect(quay.status).toBe(200)
    expect(quay.body).toContain(`data-port="${port}"`)
    expect(quay.body).toContain(translator('nl')('quay.founded'))
    const tenancy = JSON.parse((await fetchWithHost('/__tenancy', host)).body) as { tenancy: Record<string, unknown> }
    expect(tenancy.tenancy).toMatchObject({ state: 'tenant', tenantId: port, source: 'lookup', rootDomain: APEX, subdomain: slug })
    const local = await fetchWithHost('/__tenancy', `${slug}.localhost`)
    expect(local.status).toBe(404)
    expect((await fetchWithHost('/', hostOf(port), html)).status).toBe(404)
  })

  it('puts the port on the chart at once, after the seeded ports', async () => {
    const sea = await ports()
    expect(sea.map(entry => entry.id)).toEqual([...seededPorts.map(entry => entry.id), port])
    expect(sea.at(-1)).toEqual({ id: port, url: `https://${host}/`, public: expect.objectContaining({ slug, founded: true }) })
    const chart = (await fetchWithHost('/', APEX, html)).body
    expect(chart).toContain(`href="https://${host}/"`)
    expect(chart).not.toContain(hostOf(port))
    expect(await officeStatus()).toMatchObject({ closed: null, founded: 1 })
  })

  it('makes the bearer of the founding ticket its harbour master, with a cookie of its host alone', async () => {
    expect(await isHarbourMaster(host)).toBe(false)
    const res = await takeOffice(host, ticket)
    expect(res.status).toBe(303)
    expect(res.headers.location).toBe('/')
    expect(res.headers['referrer-policy']).toBe('no-referrer')
    expect(res.headers['cache-control']).toBe('no-store')
    const cookies = setCookies(res)
    expect(cookies).toHaveLength(1)
    const [pair, ...attributes] = cookies[0]!.split('; ')
    // On the live domain, so with the prefix that only a host-only, secure cookie may carry.
    expect(pair).toMatch(/^__Host-harbourmaster=h2\./)
    expect(attributes).toEqual(expect.arrayContaining(['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax']))
    expect(attributes.some(attribute => attribute.startsWith('Domain='))).toBe(false)

    const cookie = cookieOf(res)
    expect(await isHarbourMaster(host, cookie)).toBe(true)
    // Every other host refuses it, a seeded port's included.
    expect(await isHarbourMaster(hostOf('saltwick'), cookie)).toBe(false)
    // It is no captain.
    expect((JSON.parse((await fetchWithHost('/api/captain', host, { cookie })).body) as CaptainResponse).captain).toBeNull()
  })

  it('makes one harbour master: the ticket is refused when used again, elsewhere, changed or missing', async () => {
    const at = (res: { status: number, headers: Record<string, unknown> }) => {
      expect(res.status).toBe(303)
      expect((res as { headers: Record<string, unknown> }).headers['set-cookie']).toBeUndefined()
      return String(res.headers.location)
    }
    expect(at(await takeOffice(host, ticket))).toBe('/turned-away?reason=used&kind=founding')
    expect(at(await takeOffice(hostOf('saltwick'), ticket))).toBe('/turned-away?reason=elsewhere&kind=founding')
    const [prefix, payload] = ticket.split('.')
    expect(at(await takeOffice(host, `${prefix}.${payload}.forged`))).toBe('/turned-away?reason=invalid&kind=founding')
    expect(at(await fetchWithHost('/harbour-master', host))).toBe('/turned-away?reason=invalid&kind=founding')

    const page = await fetchWithHost('/turned-away?reason=used&kind=founding', host, html)
    expect(page.status).toBe(409)
    // In the port's language, Dutch.
    expect(page.body).toContain(inHtml(translator('nl')('turnedAway.founding.used')))
    // The apex has no such route.
    expect((await takeOffice(APEX, ticket)).status).toBe(404)
  })

  it('lets a captain sail there, pay its fee and trade', async () => {
    const atSaltwick = await signOn(hostOf('saltwick'))
    await trade(hostOf('saltwick'), atSaltwick, 'salt', 'buy', 4)
    const coinsBefore = (await captainAt(hostOf('saltwick'), atSaltwick))!.coins
    const cookie = await voyage(atSaltwick, 'saltwick', port)
    const captain = (await captainAt(host, cookie))!
    expect(captain.port).toBe(port)
    expect(captain.coins).toBe(coinsBefore - 3)

    const market = JSON.parse((await fetchWithHost('/api/market', host, { cookie })).body) as MarketResponse
    expect(market).toMatchObject({ port, fee: 3, rumour: null })
    // The new UUID changes the draw. Salt and iron can have the same
    // rounded price even though this port wants salt and produces iron.
    const prices = dayMarket(deriveSeaKey(TEST_SEA_SECRET, 'day-seed'), TEST_SEED_DAY, {
      id: port, produces: ['wool', 'iron'], wants: ['salt', 'fish'], charter: false,
    }, null)
    for (const id of ['salt', 'iron'] as const) {
      const expected = prices[id]
      expect(market.goods.find(good => good.good === id)).toMatchObject({
        stock: expected.normalStock,
        sell: sellPrice(expected, expected.normalStock),
      })
    }
    const sold = await trade(host, cookie, 'salt', 'sell', 4)
    expect(sold.trade).toMatchObject({ good: 'salt', side: 'sell', units: 4 })
    expect(sold.market.captain.hold.salt ?? 0).toBe(0)
    expect(sold.market.captain.coins).toBeGreaterThan(captain.coins)

    const page = await fetchWithHost('/market', host, { ...html, cookie })
    expect(page.status).toBe(200)
    expect(page.body).toContain('data-market-board')
  })

  it('restocks the founded port with the others', async () => {
    const res = await fetchWithHost('/__test/tasks/market:restock', APEX)
    expect(res.status).toBe(200)
    expect((JSON.parse(res.body) as { result: { restocked: string[] } }).result.restocked).toEqual([...seededPorts.map(entry => entry.id), port])
  })

  it('keeps its server-only fields out of every page and payload', async () => {
    for (const target of [APEX, host, hostOf('saltwick')]) {
      for (const path of ['/', '/api/ports', '/__tenancy', '/found']) {
        const res = await fetchWithHost(path, target, html)
        expect(res.body).not.toMatch(new RegExp(`canary-${port}-`))
      }
    }
  })

  it('passes the leak report on the new port', async () => {
    const report = JSON.parse((await fetchWithHost('/api/leaks', host)).body) as HostLeakReport
    expect(report.checks.map(check => [check.id, check.status])).toEqual([['cache', 'pass'], ['payload', 'pass'], ['cookie', 'pass'], ['ledger', 'pass'], ['sitemap', 'pass'], ['image', 'pass']])
    expect(report.checks.find(check => check.id === 'payload')?.detail).toContain('private canaries appeared in responses')
  })

  it('leaves a name that was never founded uncharted waters', async () => {
    const never = NAMES.find(name => !used.has(name))!
    const res = await fetchWithHost('/', hostOf(never), html)
    expect(res.status).toBe(404)
    expect(res.body).toContain('Uncharted waters')
  })

  it('founds on the apex only', async () => {
    expect((await requestFounding(await aFounding(), {}, hostOf('saltwick'))).status).toBe(404)
    expect((await requestFounding(await aFounding(), {}, host)).status).toBe(404)
    expect((await fetchWithHost('/found', hostOf('saltwick'), html)).status).toBe(404)
    expect((await fetchWithHost('/api/harbour-master', APEX)).status).toBe(404)
  })

  it('refuses a founding from another origin, and one that is not made of its picks', async () => {
    const res = await requestFounding(await aFounding(), { origin: `http://${hostOf('saltwick')}` })
    expect(res.status).toBe(403)
    expect((await requestFounding(await aFounding({ name: 'pwned' }))).status).toBe(400)
    expect((await requestFounding(await aFounding({ fee: 11 }))).status).toBe(400)
    expect((await requestFounding({})).status).toBe(400)
    expect(await officeStatus()).toMatchObject({ founded: 1 })
  })

  it('refuses a name or a spot that is taken', async () => {
    const taken = await requestFounding(await aFounding({ name: slug }))
    expect(taken.status).toBe(409)
    expect(refusalOf(taken)).toBe('name-taken')
    const seeded = await requestFounding(await aFounding({ name: 'saltwick' }))
    expect(seeded.status).toBe(409)
    expect(refusalOf(seeded)).toBe('name-taken')

    const spot = (await ports()).find(entry => entry.id === port)!.public.chart
    const crowded = await requestFounding(await aFounding({ chart: spot }))
    expect(crowded.status).toBe(409)
    expect(refusalOf(crowded)).toBe('spot-taken')
  })

  it('founds 3 ports an hour from one address, and counts no refused founding', async () => {
    const address = { 'cf-connecting-ip': '203.0.113.7' }
    // A refused founding costs nothing.
    expect((await requestFounding(await aFounding({ name: slug }), address)).status).toBe(409)
    for (let count = 0; count < 3; count++)
      await found(await aFounding(), address)
    const refused = await requestFounding(await aFounding(), address)
    expect(refused.status).toBe(429)
    expect(refusalOf(refused)).toBe('too-many')
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(3500)
    // Another address founds on.
    await found(await aFounding(), { 'cf-connecting-ip': '203.0.113.8' })
    expect(await officeStatus()).toMatchObject({ founded: 5 })
  })

  it(`holds ${FOUNDED_PORTS_LIMIT} founded ports at once, and refuses the next`, async () => {
    const current = await ports()
    const taken = new Set(current.map(entry => entry.public.slug))
    const freeNames = NAMES.filter(name => !taken.has(name) && !used.has(name))
    const freeSpots = freeAnchorages(
      current.filter(entry => !entry.public.founded).map(entry => entry.public.chart),
      current.filter(entry => entry.public.founded).map(entry => entry.public.chart),
    )
    let founded = (await officeStatus()).founded
    for (let index = 0, address = 0; founded < FOUNDED_PORTS_LIMIT; address++) {
      for (let count = 0; count < 3 && founded < FOUNDED_PORTS_LIMIT; count++, founded++, index++) {
        await found({
          name: freeNames[index]!,
          chart: freeSpots[index]!,
          produces: ['wool', 'iron'],
          wants: ['salt', 'fish'],
          flag: '#0e7490',
          language: 'nl',
          fee: 3,
        }, { 'cf-connecting-ip': `198.51.100.${address}` })
      }
    }
    expect(await officeStatus()).toEqual({ closed: 'full', founded: FOUNDED_PORTS_LIMIT, limit: FOUNDED_PORTS_LIMIT, retired: [] })
    const refused = await requestFounding(await aFounding(), { 'cf-connecting-ip': '192.0.2.1' })
    expect(refused.status).toBe(409)
    expect(refusalOf(refused)).toBe('full')
    expect((await fetchWithHost('/found', APEX, html)).body).toContain('The sea is full')
    // Every one of them is a port.
    const sea = await ports()
    expect(sea.filter(entry => entry.public.founded)).toHaveLength(FOUNDED_PORTS_LIMIT)
    expect((await fetchWithHost('/', hostOf(sea.at(-1)!.public.slug), html)).status).toBe(200)
  })
})

describe('the harbour office, when it is closed', async () => {
  await setupApp({ runtimeConfig: { harbourOfficeClosed: true } })

  it('founds no port, and says so', async () => {
    expect(await officeStatus()).toEqual({ closed: 'closed', founded: 0, limit: FOUNDED_PORTS_LIMIT, retired: [] })
    const refused = await requestFounding(await aFounding())
    expect(refused.status).toBe(503)
    expect(refusalOf(refused)).toBe('closed')
    expect((await ports()).filter(entry => entry.public.founded)).toEqual([])
    const page = await fetchWithHost('/found', APEX, html)
    expect(page.body).toContain('The harbour office is closed')
    expect(page.body).not.toContain('data-testid="harbour-office"')
  })
})
