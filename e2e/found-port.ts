import type { Page } from '@playwright/test'
import { expect } from './fixtures'
import { port } from '../playwright.config'
import type { FoundingRequest, FoundingResponse } from '../shared/types/harbour-office'
import { freeAnchorages } from '../shared/utils/harbour-office'
import { PORT_NAME_HEADS, PORT_NAME_TAILS } from '../shared/utils/port-names'

const apex = `http://localhost:${port}`

/**
 * Founds a port at the harbour office's API, as the form does, at a name and
 * a spot free now. Other tests found ports at the same time, so a taken name
 * or spot is tried again with the next.
 */
export async function foundPort(page: Page, language: FoundingRequest['language'] = 'en'): Promise<FoundingResponse> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const sea = await (await page.request.get(`${apex}/api/ports`)).json() as FoundingResponse['port'][]
    const taken = new Set(sea.map(entry => entry.public.slug))
    const names = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail)).filter(name => !taken.has(name))
    // Leave (60, 60) free for founding.spec.ts's explicit chart-click anchorage test.
    const spots = freeAnchorages(sea.filter(entry => !entry.public.founded).map(entry => entry.public.chart), sea.filter(entry => entry.public.founded).map(entry => entry.public.chart))
      .filter(spot => spot.x !== 60 || spot.y !== 60)
    const name = names[Math.floor(Math.random() * names.length)]!
    const founding: FoundingRequest = {
      name,
      chart: spots[Math.floor(Math.random() * spots.length)]!,
      produces: ['tea', 'timber'],
      wants: ['salt', 'fish'],
      flag: '#a21caf',
      language,
      fee: 2,
    }
    const res = await page.request.post(`${apex}/api/harbour-office`, { data: founding, headers: { origin: apex } })
    if (res.status() === 201)
      return await res.json() as FoundingResponse
    expect(res.status()).toBe(409)
  }
  throw new Error('No free name and spot after five attempts.')
}
