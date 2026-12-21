import type { PublicTenant } from '#tenancy'
import { expect } from 'vitest'
import type { FoundingRequest, FoundingResponse } from '../../shared/types/harbour-office'
import { freeAnchorages } from '../../shared/utils/harbour-office'
import { PORT_NAME_HEADS, PORT_NAME_TAILS } from '../../shared/utils/port-names'
import { fetchWithHost } from '../utils'
import { cookieOf, hostOf, json } from './sea'

/**
 * Founded ports over HTTP, as the harbour office and a founder's browser make
 * them, for the suites that need one.
 */

export const APEX = 'leaking.fyi'

/** Every name the word lists make, in their order. */
export const PORT_NAMES = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail))

/** The ports on the chart, as the apex lists them. */
export async function chartPorts(): Promise<PublicTenant[]> {
  return JSON.parse((await fetchWithHost('/api/ports', APEX)).body) as PublicTenant[]
}

/** Names asked for in this suite, so a test never reuses one by chance. */
const used = new Set<string>()

/**
 * Founds a port of a free name at a free spot, takes office on its host, and
 * answers its id, its host and the harbour master's cookie.
 */
export async function foundPort(change: Partial<FoundingRequest> = {}) {
  const sea = await chartPorts()
  const seeded = sea.filter(port => !port.public.founded).map(port => port.public.chart)
  const founded = sea.filter(port => port.public.founded).map(port => port.public.chart)
  const founding: FoundingRequest = {
    name: PORT_NAMES.find(name => !sea.some(port => port.public.slug === name) && !used.has(name))!,
    chart: freeAnchorages(seeded, founded)[0]!,
    produces: ['wool', 'iron'],
    wants: ['salt', 'fish'],
    flag: '#0e7490',
    language: 'en',
    fee: 3,
    ...change,
  }
  used.add(founding.name)
  const res = await fetchWithHost('/api/harbour-office', APEX, { ...json, 'cf-connecting-ip': `192.0.2.${used.size}` }, { method: 'POST', body: JSON.stringify(founding) })
  expect(res.status).toBe(201)
  const answer = JSON.parse(res.body) as FoundingResponse
  const url = new URL(answer.url)
  const host = hostOf(founding.name)
  expect(url.hostname).toBe(host)
  const office = await fetchWithHost(`${url.pathname}${url.search}`, host)
  expect(office.status).toBe(303)
  return { id: answer.port.id, slug: founding.name, host, cookie: cookieOf(office), ticket: url.searchParams.get('ticket')! }
}
