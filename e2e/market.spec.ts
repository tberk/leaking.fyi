import type { Locator, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { port, seaEvent } from '../playwright.config'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`
const kelpford = quay('kelpford')
const brinmouth = quay('brinmouth')

async function signOn(page: Page, at: string): Promise<string> {
  await page.goto(`${at}/`)
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: `Sign on as ${name}` }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  return name
}

/**
 * Waits until the page is hydrated: the market renders on the server, and
 * what is typed into it before Vue takes over is lost.
 */
async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const app = (document.querySelector('#__nuxt') as { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } } | null)?.__vue_app__
    return app?.$nuxt?.isHydrating === false
  })
}

/** Sets the units of a good's card, and returns the total its button quotes for `side`. */
async function quoteFor(card: Locator, side: 'buy' | 'sell', units: number): Promise<number> {
  await hydrated(card.page())
  const input = card.getByRole('spinbutton')
  await input.fill(String(units))
  await input.press('Enter')
  await expect(input).toHaveValue(String(units))
  const button = card.locator(`[data-trade="${side}"]`)
  await expect(button).toHaveText(new RegExp(`^${side === 'buy' ? 'Buy' : 'Sell'} for \\d+$`))
  return Number((await button.textContent())!.match(/\d+/)![0])
}

test('buys wool cheap in Kelpford and sells it dear in Brinmouth, for a profit', async ({ page }) => {
  expect(seaEvent).toBe('blockade:foamwell')
  await signOn(page, kelpford)

  await page.getByTestId('captain-market').click()
  await expect(page).toHaveURL(`${kelpford}/market`)
  await expect(page).toHaveTitle('The market of Kelpford · leaking.fyi')
  const board = page.getByTestId('market-board')
  await expect(board).toBeVisible()
  await expect(page.getByTestId('market-coins')).toHaveText('100')
  await expect(page.getByTestId('market-fee')).toHaveText('4 coins')

  // Kelpford produces wool.
  const wool = board.locator('[data-good="wool"]')
  await expect(wool.locator('[data-stock]')).toHaveText('80')
  const cost = await quoteFor(wool, 'buy', 6)
  await wool.locator('[data-trade="buy"]').click()
  await expect(page.getByTestId('market-success')).toHaveText(`Bought 6 wool for ${cost} coins.`)
  await expect(page.getByTestId('market-coins')).toHaveText(String(100 - cost))
  await expect(page.getByTestId('market-hold')).toHaveText('6 of 20')
  await expect(wool.locator('[data-stock]')).toHaveText('74')
  await expect(wool.locator('[data-aboard]')).toHaveText('6')
  await expect(page.getByTestId('market-ledger').locator('li').first()).toContainText(`Bought 6 wool for ${cost} coins`)

  // Foamwell is blockaded today: no ticket is asked for, and no voyage spent.
  await page.getByRole('link', { name: 'Back to the quay' }).click()
  await expect(page.getByRole('button', { name: 'Foamwell is blockaded' })).toBeDisabled()
  await expect(page.getByTestId('sea-today')).toHaveText('Today at sea: a blockade of Foamwell: no ship may sail there today.')
  await page.getByRole('button', { name: 'Sail to Brinmouth' }).click()
  await expect(page).toHaveURL(`${brinmouth}/`)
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
  await expect(page.getByText('Your ship lies at Brinmouth.')).toBeVisible()
  await expect(page.getByTestId('market-board')).toHaveCount(0)

  // The ship's log on Brinmouth: the ledger holds Brinmouth's trades only.
  await page.goto(`${brinmouth}/market`)
  await page.getByRole('button', { name: 'Ship\'s log' }).click()
  const report = page.getByTestId('leak-report')
  for (const check of ['cache', 'payload', 'cookie', 'ledger'])
    await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
})

test('tells a stranger no prices, and the apex has no market', async ({ page }) => {
  const res = await page.goto(`${kelpford}/market`)
  expect(res?.status()).toBe(200)
  await expect(page.getByTestId('market-closed')).toHaveAttribute('data-reason', 'no-captain')
  await expect(page.getByTestId('market-board')).toHaveCount(0)
  expect((await page.request.get(`${kelpford}/api/market`)).status()).toBe(401)

  await page.getByRole('link', { name: 'Sign on at the quay' }).click()
  await expect(page).toHaveURL(`${kelpford}/`)
  await expect(page.getByTestId('captain-ashore')).toBeVisible()

  expect((await page.goto(`${apex}/market`))?.status()).toBe(404)
})

test('names today\'s event on the chart', async ({ page }) => {
  await page.goto(`${apex}/`)
  await expect(page.getByTestId('sea-today')).toHaveAttribute('data-event', 'blockade')
  await expect(page.getByTestId('sea-today')).toHaveAttribute('data-event-port', 'foamwell')
})
