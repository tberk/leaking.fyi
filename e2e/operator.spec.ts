import type { Page } from '@playwright/test'
import { expect, test, openShipsLog } from './fixtures'
import { port } from '../playwright.config'
import type { FoundingRequest, FoundingResponse } from '../shared/types/harbour-office'
import type { OperatorResponse } from '../shared/types/operator'
import { freeAnchorages } from '../shared/utils/harbour-office'
import { PORT_NAME_HEADS, PORT_NAME_TAILS } from '../shared/utils/port-names'

const apex = `http://localhost:${port}`
const operatorHost = `http://harbourmaster.localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`

const SEEDED = ['saltwick', 'gullhaven', 'tidemoor', 'brinmouth', 'kelpford', 'foamwell']

/** A tile's number, as the page shows it. */
async function stat(page: Page, id: string): Promise<number> {
  const text = await page.locator(`[data-stat="${id}"] [data-testid="stat-value"]`).textContent()
  return Number(text!.replaceAll(',', '').replace('%', ''))
}

/** Reads the numbers again, and waits until the page shows the answer. */
async function refresh(page: Page): Promise<void> {
  const readAt = page.getByTestId('operator-read-at')
  const before = await readAt.getAttribute('datetime')
  const answered = page.waitForResponse(res => new URL(res.url()).pathname === '/api/operator')
  await page.getByTestId('operator-refresh').click()
  expect((await answered).status()).toBe(200)
  await expect(readAt).not.toHaveAttribute('datetime', before!)
}

/**
 * Founds a port at the harbour office's API, as the form does, at a name and
 * a spot free now. Other tests found ports at the same time, so a taken name
 * or spot is tried again with the next.
 */
async function foundPort(page: Page): Promise<FoundingResponse['port']> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const sea = await (await page.request.get(`${apex}/api/ports`)).json() as OperatorResponse['ports']
    const taken = new Set(sea.map(entry => entry.public.slug))
    const names = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail)).filter(name => !taken.has(name))
    const spots = freeAnchorages(sea.filter(entry => !entry.public.founded).map(entry => entry.public.chart), sea.filter(entry => entry.public.founded).map(entry => entry.public.chart))
    const name = names[Math.floor(Math.random() * names.length)]!
    const founding: FoundingRequest = {
      name,
      chart: spots[Math.floor(Math.random() * spots.length)]!,
      produces: ['tea', 'timber'],
      wants: ['salt', 'fish'],
      flag: '#a21caf',
      language: 'en',
      fee: 2,
    }
    const res = await page.request.post(`${apex}/api/harbour-office`, { data: founding, headers: { origin: apex } })
    if (res.status() === 201)
      return (await res.json() as FoundingResponse).port
    expect(res.status()).toBe(409)
  }
  throw new Error('No free name and spot after five attempts.')
}

test('shows every port on the operator host, and the cache numbers move as a founded port is requested', async ({ page }) => {
  await page.goto(`${operatorHost}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Harbourmaster')
  // No apex navigation: its pages are not served here.
  await expect(page.getByRole('link', { name: 'Found' })).toHaveCount(0)

  // Every seeded port, by the subdomain resolver; ports founded by other tests after them.
  const rows = page.getByTestId('operator-port')
  for (const [index, id] of SEEDED.entries()) {
    await expect(rows.nth(index)).toHaveAttribute('data-port', id)
    await expect(rows.nth(index)).toHaveAttribute('data-founded', 'false')
    await expect(rows.nth(index).getByText('subdomain')).toBeVisible()
  }

  const lookups = await stat(page, 'lookups')
  const calls = await stat(page, 'calls')

  // A port founded now is on the register once the numbers are read again.
  const { id, public: { slug } } = await foundPort(page)
  await refresh(page)
  const row = page.locator(`[data-testid="operator-port"][data-port="${id}"]`)
  await expect(row).toHaveAttribute('data-founded', 'true')
  await expect(row.getByText('lookup')).toBeVisible()
  await expect(row.getByRole('link')).toHaveAttribute('href', `${quay(slug)}/`)

  // Its host is requested: the first request asks the resolver, the rest
  // are answered from the cache. Other tests request hosts at the same time,
  // so the numbers move at least this far.
  for (let i = 0; i < 5; i++)
    expect((await page.request.get(`${quay(slug)}/api/ports`)).status()).toBe(200)
  await refresh(page)
  expect(await stat(page, 'lookups')).toBeGreaterThanOrEqual(lookups + 5)
  expect(await stat(page, 'calls')).toBeGreaterThanOrEqual(calls + 1)
  expect(await stat(page, 'cached')).toBeGreaterThanOrEqual(1)
  await expect(page.locator('[data-stat="cached"]')).not.toContainText('0 with a port')
  await expect(page.locator('[data-stat="hit-rate"]')).toContainText('answered from the cache')
  expect(await stat(page, 'hit-rate')).toBeGreaterThan(0)

  // The ship's log: a reserved subdomain, no port, and the lookup resolver never asked.
  await openShipsLog(page)
  await expect(page.getByTestId('resolution-matched-by')).toHaveText(`The root domain localhost, with harbourmaster as a reserved subdomain`)
  await expect(page.getByTestId('resolution-port')).toHaveText('None: the operator host is no port')
  await expect(page.getByTestId('resolution-lookup-resolver')).toHaveText('Not asked: a reserved subdomain never reaches a resolver')
  await expect(page.getByTestId('resolution-route-scope')).toHaveText('None: every host is served this page')
  const report = page.getByTestId('leak-report')
  for (const check of ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'])
    await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
})

test('answers the pages scoped to the apex or to a port with a 404 on the operator host', async ({ page }) => {
  for (const path of ['/found', '/captains', '/leaks', '/market']) {
    const res = await page.goto(`${operatorHost}${path}`)
    expect(res?.status(), path).toBe(404)
    await expect(page.getByTestId('error-title')).toHaveText('Nothing moored here')
  }
  await page.getByRole('link', { name: 'To the sea chart' }).click()
  await expect(page).toHaveURL(`${apex}/`)
})

test('keeps the operator\'s numbers to the operator host', async ({ page }) => {
  for (const host of [apex, quay('saltwick')])
    expect((await page.request.get(`${host}/api/operator`)).status()).toBe(404)
})
