import type { Page } from '@playwright/test'
import { expect, test, hydrated } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`
const saltwick = quay('saltwick')

/** The flag colour `<html>` is painted with. */
function flagOf(page: Page): Promise<string> {
  return page.evaluate(() => document.documentElement.style.getPropertyValue('--flag'))
}

test('runs a founded port from its dashboard: fee and flag, fees and ledger, and closing it', async ({ page, browser }) => {
  // Found a port at the harbour office, in teal, at the fee of 5 it offers.
  await page.goto(`${apex}/found`)
  await hydrated(page)
  const offer = page.getByTestId('found-name')
  const slug = (await offer.getAttribute('data-port-slug'))!
  const name = (await offer.textContent())!.trim()
  await page.getByText('Customize your port').click()
  await page.getByRole('radio', { name: 'Teal' }).check({ force: true })
  await page.getByRole('button', { name: `Found ${name}` }).click()
  await expect(page).toHaveURL(`${quay(slug)}/`)
  const id = (await page.locator('html').getAttribute('data-port'))!
  expect(id).toBeTruthy()
  expect(id).not.toBe(slug)

  // The harbour master opens the dashboard from the quay.
  await page.getByRole('link', { name: 'Open the dashboard' }).click()
  await expect(page).toHaveURL(`${quay(slug)}/dashboard`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
  await expect(page.getByTestId('dashboard-fees')).toHaveText('0 coins')
  await expect(page.getByTestId('dashboard-charter')).toHaveText('None')
  await page.getByText('Its goods', { exact: true }).click()
  await expect(page.getByText(/, produced$/).first()).toBeVisible()
  // With no trade yet, the port is abandoned 24 hours after its founding.
  await expect(page.getByTestId('dashboard-abandoned-at')).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/)
  await expect(page.getByTestId('dashboard-ledger-empty')).toBeVisible()
  expect(await flagOf(page)).toBe('#0f766e')

  // A captain, in a browser of their own, sails there, pays the fee and trades.
  const captain = await (await browser.newContext()).newPage()
  await captain.goto(`${saltwick}/`)
  const captainOffer = captain.getByTestId('captain-offer')
  await expect(captainOffer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  await captain.getByRole('button', { name: `Sign on as ${(await captainOffer.textContent())!.trim()}` }).click()
  const destinations = captain.getByTestId('founded-destinations')
  await destinations.getByRole('combobox').click()
  await captain.getByRole('option', { name }).click()
  await destinations.getByRole('button', { name: `Sail to ${name}` }).click()
  await expect(captain).toHaveURL(`${quay(slug)}/`)
  await expect(captain.getByTestId('captain-coins')).toHaveText('95')
  await captain.getByTestId('captain-market').click()
  await expect(captain.getByTestId('market-fee')).toHaveText('5 coins')
  await hydrated(captain)
  const goods = await captain.getByTestId('market-board').locator('[data-good]').evaluateAll(cards => cards.map(card => card.getAttribute('data-good')))
  const good = goods[0]!
  await captain.getByTestId('market-board').locator(`[data-good="${good}"]`).locator('[data-trade="buy"]').click()
  await expect(captain.getByTestId('market-success')).toContainText('Bought 1')

  // The captain is no harbour master.
  const refused = await captain.goto(`${quay(slug)}/dashboard`)
  expect(refused?.status()).toBe(403)
  await expect(captain.getByTestId('dashboard-refused')).toContainText(`Only the harbour master of ${name} may open its dashboard`)

  // The dashboard counts the fee, and its ledger holds the trade made here.
  await page.reload()
  await expect(page.getByTestId('dashboard-fees')).toHaveText('5 coins')
  await expect(page.getByTestId('dashboard-trades')).toHaveText('1')
  const ledger = page.getByTestId('dashboard-ledger').locator('li')
  await expect(ledger).toHaveCount(1)
  await expect(ledger.first()).toHaveAttribute('data-ledger-port', id)
  await expect(ledger.first()).toContainText('Bought 1')

  // A new fee and flag: the dashboard comes back in the new flag.
  await hydrated(page)
  const fee = page.getByTestId('dashboard-fee').getByRole('slider')
  await fee.focus()
  for (let step = 0; step < 3; step++)
    await fee.press('ArrowRight')
  await page.getByRole('radio', { name: 'Red' }).check({ force: true })
  await page.getByRole('button', { name: 'Save the fee and the flag' }).click()
  await expect(page.getByTestId('dashboard-saved')).toBeVisible()
  await expect(page).toHaveURL(`${quay(slug)}/dashboard`)
  expect(await flagOf(page)).toBe('#b91c1c')

  // The port and the chart see both at once.
  await page.goto(`${quay(slug)}/`)
  expect(await flagOf(page)).toBe('#b91c1c')
  await page.goto(`${apex}/`)
  await expect(page.locator(`[data-chart-port="${id}"] rect`)).toHaveAttribute('fill', '#b91c1c')
  await captain.goto(`${quay(slug)}/market`)
  await expect(captain.getByTestId('market-fee')).toHaveText('8 coins')
  expect(await flagOf(captain)).toBe('#b91c1c')

  // Open the dashboard directly with the master's cookie and no icons cached from the quay.
  const master = await browser.newPage({ storageState: await page.context().storageState() })
  await master.goto(`${quay(slug)}/dashboard`)
  await hydrated(master)
  await expect(master.getByRole('button', { name: `Close ${name}`, exact: true })).toBeHidden()
  await master.getByText('Close the port', { exact: true }).click()
  await master.getByRole('button', { name: `Close ${name}`, exact: true }).click()
  const requests: string[] = []
  master.on('request', (request) => {
    if (request.method() === 'GET' && new URL(request.url()).origin === quay(slug))
      requests.push(request.url())
  })
  await master.getByTestId('dashboard-close-confirm').click()
  const closed = master.getByTestId('dashboard-closed')
  await expect(closed).toContainText(`${name} is closed`)
  // The captain's ship goes back to Saltwick, where it sailed from.
  await expect(master.getByTestId('dashboard-closed-ships')).toContainText('Ships lying here moved, each to the port it last sailed from')
  await expect(master.getByTestId('dashboard-closed-ships')).toContainText(': one ship to Saltwick.')
  await closed.getByRole('link', { name: 'To the sea chart' }).click()
  await expect(master).toHaveURL(`${apex}/#chart`)
  expect(requests).toEqual([])
  await expect(master.locator('[data-chart-port]').first()).toBeVisible()
  await expect(master.locator(`[data-chart-port="${id}"]`)).toHaveCount(0)
  await master.close()

  const gone = await page.goto(`${quay(slug)}/`)
  expect(gone?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Uncharted waters')

  // The captain's ship lies at Saltwick, where its captain's cookie finds it.
  await captain.goto(`${saltwick}/`)
  await expect(captain.getByTestId('captain-whereabouts')).toHaveText('Docked at Saltwick')
  await captain.context().close()
})
