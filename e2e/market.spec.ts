import type { Locator, Page } from '@playwright/test'
import type { TradeResponse } from '../shared/types/market'
import { describeTrade, expect, test, translator, hydrated } from './fixtures'
import { port, seaEvent } from '../playwright.config'

const quay = (id: string) => `http://${id}.localhost:${port}`
const saltwick = quay('saltwick')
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

/** Read the visible total before a click or Enter can commit the input. */
async function quoteFor(card: Locator, side: 'buy' | 'sell', t = en): Promise<number> {
  await expect(card.getByRole('spinbutton')).toBeFocused()
  const button = card.locator(`[data-trade="${side}"]`)
  const [before, after] = t(side === 'buy' ? 'market.buyFor' : 'market.sellFor', { total: '{total}' }).split('{total}')
  const quote = new RegExp(`^${before}(\\d+)${after}$`)
  await expect(button).toHaveText(quote)
  return Number(quote.exec((await button.textContent())!.trim())![1])
}

test('keeps the trade controls disabled while the market scripts are delayed', async ({ page }) => {
  await signOn(page, saltwick)
  const scripts = Promise.withResolvers<undefined>()
  await page.route('**/_nuxt/*.js', async (route) => {
    await scripts.promise
    await route.continue()
  })
  const salt = page.locator('[data-good="salt"]')
  const input = salt.getByRole('spinbutton', { name: 'Units of salt' })
  const increment = salt.getByRole('button', { name: 'Increment' })
  const buy = salt.locator('[data-trade="buy"]')
  try {
    await page.goto(`${saltwick}/market`, { waitUntil: 'commit' })
    await expect(input).toBeDisabled()
    await expect(increment).toBeDisabled()
    await expect(buy).toBeDisabled()
  }
  finally {
    scripts.resolve(undefined)
  }
  await expect(input).toBeEditable()
  await expect(increment).toBeEnabled()
  await expect(buy).toBeEnabled()
  await input.fill('3')
  await hydrated(page)
  await expect(input).toHaveValue('3')
})

test('quotes keyboard and stepper changes and refuses invalid quantities on both sides', async ({ page }) => {
  await signOn(page, saltwick)
  await page.goto(`${saltwick}/market`)
  const salt = page.locator('[data-good="salt"]')
  const input = salt.getByRole('spinbutton')
  const buy = salt.locator('[data-trade="buy"]')
  const sell = salt.locator('[data-trade="sell"]')
  await input.fill('5')
  const cost = await quoteFor(salt, 'buy')
  await input.press('ArrowDown')
  await expect(input).toHaveValue('4')
  expect(await quoteFor(salt, 'buy')).toBeLessThan(cost)
  await salt.getByRole('button', { name: 'Increment' }).click()
  await expect(input).toHaveValue('5')
  await expect(buy).toHaveText(`Buy for ${cost}`)
  await input.press('Tab')
  await expect(buy).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('market-coins')).toHaveText(String(100 - cost))
  await expect(input).toHaveValue('1')
  await expect(sell).toBeEnabled()

  for (const value of ['', '0', '-1', '1.5', '1.0001', '21']) {
    await input.fill(value)
    await expect(input).toHaveValue(value)
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await expect(buy).toBeDisabled()
    await expect(sell).toBeDisabled()
    await input.blur()
    await expect(buy).toBeDisabled()
    await expect(sell).toBeDisabled()
  }

  await input.fill('3')
  await salt.getByRole('button', { name: 'Decrement' }).click()
  await expect(input).toHaveValue('2')
  const income = await quoteFor(salt, 'sell')
  await sell.click()
  await expect(page.getByTestId('market-coins')).toHaveText(String(100 - cost + income))
  await expect(salt.locator('[data-aboard]')).toHaveText('3')
})

test('submits the visible quote and refreshes it when another trade moves the price', async ({ page }) => {
  await signOn(page, saltwick)
  await page.goto(`${saltwick}/market`)
  const fish = page.locator('[data-good="fish"]')
  await fish.getByRole('spinbutton').fill('5')
  const total = await quoteFor(fish, 'buy')
  const trade = { good: 'fish', side: 'buy', units: 5, total }
  const url = `${saltwick}/api/market/trade`
  const other = await page.request.post(url, { headers: { 'x-port-id': 'saltwick' }, data: trade })
  expect(other.status()).toBe(201)
  const { market } = await other.json() as TradeResponse
  const updated = market.goods.find(item => item.good === trade.good)!.buyTotals[trade.units - 1]!
  expect(updated).toBeGreaterThan(total)
  const response = page.waitForResponse(url)
  await fish.locator('[data-trade="buy"]').click()
  const refusal = await response
  expect(refusal.request().postDataJSON()).toEqual(trade)
  expect(refusal.status()).toBe(409)
  await expect(page.getByTestId('market-failure')).toHaveText(en('market.failures.moved'))
  await expect(fish.locator('[data-aboard]')).toHaveText('5')
  await expect(fish.getByRole('spinbutton')).toHaveValue('5')
  await expect(fish.locator('[data-trade="buy"]')).toHaveText(`Buy for ${updated}`)
})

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
  const units = wool.getByRole('spinbutton')
  await units.fill('')
  await units.pressSequentially('2,5')
  await expect(units).toHaveValue('2,5')
  await expect(wool.locator('[data-trade="buy"]')).toBeDisabled()
  await units.fill('6')
  const cost = await quoteFor(wool, 'buy', de)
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
  const back = page.getByRole('link', { name: de('common.backToQuay') })
  await expect(back).toBeInViewport({ ratio: 1 })
  await back.click()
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
  await sellWool.getByRole('spinbutton').fill('6')
  const income = await quoteFor(sellWool, 'sell')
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
})

test('tells a stranger no prices and links back to the quay to sign on', async ({ page }) => {
  const res = await page.goto(`${kelpford}/market`)
  expect(res?.status()).toBe(200)
  await expect(page.getByTestId('market-closed')).toHaveAttribute('data-reason', 'no-captain')
  await expect(page.getByTestId('market-board')).toHaveCount(0)

  await page.getByRole('link', { name: de('market.closed.signOn') }).click()
  await expect(page).toHaveURL(`${kelpford}/`)
  await expect(page.getByTestId('captain-ashore')).toBeVisible()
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

test.describe('first voyage on a phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })

  test('keeps the first actions and trade controls usable in every port language', async ({ page }) => {
    for (const [id, language] of [['saltwick', 'en'], ['gullhaven', 'nl'], ['kelpford', 'de'], ['tidemoor', 'fr'], ['foamwell', 'es']] as const) {
      const t = translator(language)
      await signOn(page, quay(id), t)
      const market = page.getByTestId('captain-market')
      await expect(market).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('link', { name: t('captain.sail'), exact: true })).toBeInViewport({ ratio: 1 })
      await market.tap()
      await hydrated(page)
      const salt = page.locator('[data-good="salt"]')
      const units = salt.getByRole('spinbutton')
      await units.fill('')
      const fraction = language === 'en' ? '1.5' : '1,5'
      await units.pressSequentially(fraction)
      await expect(units).toHaveValue(fraction)
      await expect(salt.locator('[data-trade="buy"]')).toBeDisabled()
      await units.fill('1')
      for (const button of await salt.getByRole('button').all())
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await page.getByRole('link', { name: t('tavern.title') }).tap()
      await expect(page.getByTestId('tavern').getByRole('heading')).toBeFocused()
      expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBe(320)
    }
  })
})

test('sails with cargo directly from the market and loads destinations on demand', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const name = await signOn(page, saltwick)
  await expect(page.getByTestId('sea-map-ship')).toBeVisible()
  let reads = 0
  page.on('request', (request) => {
    if (request.url() === `${saltwick}/api/ports`)
      reads++
  })

  await page.getByTestId('captain-market').click()
  const buy = page.locator('[data-good="salt"] [data-trade="buy"]')
  await expect(buy).toBeEnabled()
  await expect(buy).toBeInViewport({ ratio: 1 })
  await buy.click()
  // Browsing to the last card must not strand the receipt or the sailing controls.
  await page.locator('[data-good="iron"]').scrollIntoViewIfNeeded()
  const receipt = page.getByTestId('market-success')
  await expect(receipt).toContainText('Bought 1 salt')
  await expect(receipt).toBeInViewport({ ratio: 1 })
  const sail = page.getByRole('button', { name: 'Sail', exact: true })
  await expect(sail).toBeInViewport({ ratio: 1 })
  await expect(sail).toHaveAttribute('aria-expanded', 'false')
  expect(reads).toBe(0)
  await sail.press('Enter')
  await expect(sail).toHaveAttribute('aria-expanded', 'true')
  const gullhaven = page.getByRole('button', { name: 'Sail to Gullhaven' })
  await expect(gullhaven).toBeInViewport({ ratio: 1 })
  await expect(gullhaven).toContainText('Timber · Wool')
  await expect(page.getByRole('button', { name: 'Foamwell is blockaded' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Sail to Saltwick' })).toHaveCount(0)
  expect(reads).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

  await gullhaven.click()
  await expect(page).toHaveURL(`${quay('gullhaven')}/`)
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  await expect(page.getByTestId('captain-hold')).toHaveText(/^1 /)
  await expect(page.getByTestId('captain-voyages')).toHaveText(/^11 /)
})

test('drops the market when the session expires while choosing a destination', async ({ page }) => {
  await signOn(page, saltwick)
  await page.getByTestId('captain-market').click()
  await page.getByRole('button', { name: 'Sail', exact: true }).click()
  const destination = page.getByRole('button', { name: 'Sail to Gullhaven' })
  await expect(destination).toBeEnabled()
  await page.context().clearCookies()
  await destination.click()
  await expect(page.getByTestId('market-closed')).toHaveAttribute('data-reason', 'no-captain')
  await expect(page.getByTestId('market-board')).toHaveCount(0)
})

test('drops the board and offers a full reload when the hostname changes hands', async ({ page }) => {
  const name = await signOn(page, brinmouth)
  await page.goto(`${brinmouth}/market`)
  const board = page.getByTestId('market-board')
  await expect(board).toContainText(name)

  // Simulate an old page ID on both requests. The server still sees a
  // valid cookie and a price that would otherwise allow the trade.
  const ids: string[] = []
  await page.route(`${brinmouth}/api/market**`, async (route) => {
    const headers = route.request().headers()
    ids.push(headers['x-port-id']!)
    await route.continue({ headers: { ...headers, 'x-port-id': 'previous-port' } })
  })
  const trade = page.waitForResponse(`${brinmouth}/api/market/trade`)
  const refresh = page.waitForResponse(`${brinmouth}/api/market`)
  await board.locator('[data-good="wool"] [data-trade="buy"]').click()
  expect((await trade).status()).toBe(409)
  expect((await refresh).status()).toBe(409)
  expect(ids).toEqual(['brinmouth', 'brinmouth'])
  await expect(page.getByRole('alert')).toContainText(en('market.replaced'))
  await expect(board).toHaveCount(0)

  const document = page.waitForRequest(request => request.isNavigationRequest() && request.url() === `${brinmouth}/market`)
  await page.getByRole('link', { name: en('market.reload') }).click()
  await document
  await expect(board).toContainText(name)
  await expect(page.getByTestId('market-coins')).toHaveText('100')
})

for (const source of ['trade', 'refresh']) {
  test(`discards a successful ${source} response from a different port`, async ({ page }) => {
    await signOn(page, saltwick)
    const replacement = await (await page.request.get(`${saltwick}/api/market`)).json()
    await signOn(page, brinmouth)
    await page.goto(`${brinmouth}/market`)
    const board = page.getByTestId('market-board')
    if (source === 'trade') {
      await page.route(`${brinmouth}/api/market/trade`, route => route.fulfill({ status: 201, json: { market: replacement } }))
      await board.locator('[data-good="wool"] [data-trade="buy"]').click()
    }
    else {
      await page.route(`${brinmouth}/api/voyage`, route => route.fulfill({ status: 409 }))
      await page.route(`${brinmouth}/api/market`, route => route.fulfill({ json: replacement }))
      await page.getByRole('button', { name: 'Sail', exact: true }).click()
      const voyage = page.waitForRequest(`${brinmouth}/api/voyage`)
      await page.getByRole('button', { name: 'Sail to Gullhaven' }).click()
      expect((await voyage).headers()['x-port-id']).toBe('brinmouth')
    }
    await expect(page.getByRole('alert')).toContainText(en('market.replaced'))
    await expect(board).toHaveCount(0)
    await expect(page.getByTestId('market-success')).toHaveCount(0)
  })
}
