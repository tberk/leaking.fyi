import type { Locator, Page } from '@playwright/test'
import { describeTrade, expect, test, translator, hydrated, openShipsLog, runLiveChecks } from './fixtures'
import { port, seaEvent } from '../playwright.config'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`
const kelpford = quay('kelpford')
const brinmouth = quay('brinmouth')

// Kelpford speaks German, Brinmouth English.
const de = translator('de')
const en = translator('en')

async function signOn(page: Page, at: string, t = en): Promise<string> {
  await page.goto(`${at}/`)
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: t('captain.signOn.action', { captain: name }) }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  return name
}

/** Sets the units of a good's card, and returns the total its button quotes for `side`, in the page's language. */
async function quoteFor(card: Locator, side: 'buy' | 'sell', units: number, t = en): Promise<number> {
  await hydrated(card.page())
  const input = card.getByRole('spinbutton')
  await input.fill(String(units))
  await input.press('Enter')
  await expect(input).toHaveValue(String(units))
  const button = card.locator(`[data-trade="${side}"]`)
  const [before, after] = t(side === 'buy' ? 'market.buyFor' : 'market.sellFor', { total: '{total}' }).split('{total}')
  const quote = new RegExp(`^${before}(\\d+)${after}$`)
  await expect(button).toHaveText(quote)
  return Number(quote.exec((await button.textContent())!.trim())![1])
}

test('buys wool cheap in Kelpford and sells it dear in Brinmouth, for a profit', async ({ page }) => {
  expect(seaEvent).toBe('blockade:foamwell')
  await signOn(page, kelpford, de)

  // Kelpford's market, in German.
  await page.getByTestId('captain-market').click()
  await expect(page).toHaveURL(`${kelpford}/market`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page).toHaveTitle(`${de('market.title', { port: 'Kelpford' })} · leaking.fyi`)
  const board = page.getByTestId('market-board')
  await expect(board).toBeVisible()
  await expect(page.getByTestId('market-coins')).toHaveText('100')
  await expect(page.getByTestId('market-fee')).toHaveText('4 Münzen')

  // Kelpford produces wool.
  const wool = board.locator('[data-good="wool"]')
  await expect(wool.locator('[data-stock]')).toHaveText('80')
  const cost = await quoteFor(wool, 'buy', 6, de)
  await wool.locator('[data-trade="buy"]').click()
  const bought = describeTrade(de, { side: 'buy', units: 6, good: 'wool', total: cost })
  expect(bought).toBe(`6 Einheiten Wolle für ${cost} Münzen gekauft`)
  await expect(page.getByTestId('market-success')).toHaveText(`${bought}.`)
  await expect(page.getByTestId('market-coins')).toHaveText(String(100 - cost))
  await expect(page.getByTestId('market-hold')).toHaveText('6 von 20')
  await expect(wool.locator('[data-stock]')).toHaveText('74')
  await expect(wool.locator('[data-aboard]')).toHaveText('6')
  await expect(page.getByTestId('market-ledger').locator('li').first()).toContainText(bought)

  // Foamwell is blockaded today: no ticket is asked for, and no voyage spent.
  await page.getByRole('link', { name: de('common.backToQuay') }).click()
  await expect(page.getByRole('button', { name: de('captain.blockaded', { port: 'Foamwell' }) })).toBeDisabled()
  await expect(page.getByTestId('sea-today')).toHaveText('Heute auf See: eine Blockade von Foamwell, heute darf kein Schiff dorthin segeln.')
  await page.getByRole('button', { name: de('captain.sailTo', { port: 'Brinmouth' }) }).click()

  // Brinmouth speaks English.
  await expect(page).toHaveURL(`${brinmouth}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByTestId('captain-coins')).toHaveText(String(100 - cost - 5))

  // Brinmouth wants wool.
  await page.getByTestId('captain-market').click()
  const sellWool = page.getByTestId('market-board').locator('[data-good="wool"]')
  const income = await quoteFor(sellWool, 'sell', 6)
  await sellWool.locator('[data-trade="sell"]').click()
  await expect(page.getByTestId('market-success')).toHaveText(`Sold 6 wool for ${income} coins.`)
  const coins = 100 - cost - 5 + income
  await expect(page.getByTestId('market-coins')).toHaveText(String(coins))
  expect(coins).toBeGreaterThan(100)
  await expect(page.getByTestId('market-hold')).toHaveText('0 of 20')
  for (const entry of await page.getByTestId('market-ledger').locator('li').all())
    await expect(entry).toHaveAttribute('data-ledger-port', 'brinmouth')

  // The market left behind no longer answers the ship.
  await page.goto(`${kelpford}/market`)
  await expect(page.getByTestId('market-closed')).toHaveAttribute('data-reason', 'elsewhere')
  await expect(page.getByText(de('market.closed.elsewhere', { port: 'Brinmouth' }))).toBeVisible()
  await expect(page.getByTestId('market-board')).toHaveCount(0)

  // The ship's log on Brinmouth: the ledger holds Brinmouth's trades only.
  await page.goto(`${brinmouth}/market`)
  await openShipsLog(page)
  const report = await runLiveChecks(page)
  for (const check of ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'])
    await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
})

test('tells a stranger no prices, and the apex has no market', async ({ page }) => {
  const res = await page.goto(`${kelpford}/market`)
  expect(res?.status()).toBe(200)
  await expect(page.getByTestId('market-closed')).toHaveAttribute('data-reason', 'no-captain')
  await expect(page.getByTestId('market-board')).toHaveCount(0)
  expect((await page.request.get(`${kelpford}/api/market`)).status()).toBe(401)

  await page.getByRole('link', { name: de('market.closed.signOn') }).click()
  await expect(page).toHaveURL(`${kelpford}/`)
  await expect(page.getByTestId('captain-ashore')).toBeVisible()

  expect((await page.goto(`${apex}/market`))?.status()).toBe(404)
})

test('names today\'s event on the chart', async ({ page }) => {
  await page.goto(`${apex}/`)
  await expect(page.getByTestId('sea-today')).toHaveAttribute('data-event', 'blockade')
  await expect(page.getByTestId('sea-today')).toHaveAttribute('data-event-port', 'foamwell')
})

test('refreshes a stale market in the browser when the captain session disappears', async ({ page }) => {
  await signOn(page, brinmouth)
  await page.getByTestId('captain-market').click()
  await expect(page.getByTestId('market-board')).toBeVisible()
  await hydrated(page)
  await page.context().clearCookies()
  const refresh = page.waitForResponse(`${brinmouth}/api/market`)
  await page.locator('[data-good="wool"] [data-trade="buy"]').click()
  expect((await refresh).status()).toBe(401)
  await expect(page.getByTestId('market-closed')).toHaveAttribute('data-reason', 'no-captain')
  await expect(page.getByTestId('market-board')).toHaveCount(0)
})

test('hides the old board during a refresh and reports a failed read', async ({ page }) => {
  const captain = await signOn(page, brinmouth)
  await page.getByTestId('captain-market').click()
  const board = page.getByTestId('market-board')
  await expect(board).toContainText(captain)
  await hydrated(page)
  await page.context().clearCookies()

  const resume = Promise.withResolvers<undefined>()
  await page.route(`${brinmouth}/api/market`, async (route) => {
    await resume.promise
    await route.fulfill({ status: 503, json: { message: 'private error detail' } })
  })
  const refresh = page.waitForRequest(`${brinmouth}/api/market`)
  await board.locator('[data-good="wool"] [data-trade="buy"]').click()
  await refresh
  await expect(board).toBeHidden()
  resume.resolve(undefined)

  await expect(page.getByRole('alert')).toContainText(en('error.failed.text'))
  await expect(board).toHaveCount(0)
  await expect(page.getByTestId('market-closed')).toHaveCount(0)
  await expect(page.getByText('private error detail')).toHaveCount(0)
})
