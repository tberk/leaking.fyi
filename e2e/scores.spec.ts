import type { Page } from '@playwright/test'
import { expect, test, translator } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`

// Tidemoor speaks French.
const fr = translator('fr')

async function signOn(page: Page, at: string): Promise<string> {
  await page.goto(`${at}/`)
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: fr('captain.signOn.action', { captain: name }) }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  return name
}

test('puts a captain who sailed on today\'s standings, on the apex', async ({ page }) => {
  const name = await signOn(page, quay('tidemoor'))

  // Signing on is not enough to be on the table.
  await page.goto(`${apex}/captains`)
  await expect(page).toHaveTitle('Captains · leaking.fyi')
  const today = page.getByTestId('standings-today')
  await expect(today.getByRole('heading', { name: 'Today\'s standings' })).toBeVisible()
  await expect(today.getByTestId('standing-name').filter({ hasText: name })).toHaveCount(0)
  await expect(page.getByTestId('standings-yesterday')).toContainText('No captain sailed or traded yesterday.')

  // A voyage to Saltwick, whose fee is 4, puts them on it.
  await page.goto(`${quay('tidemoor')}/`)
  await page.getByRole('button', { name: fr('captain.sailTo', { port: 'Saltwick' }) }).click()
  await expect(page).toHaveURL(`${quay('saltwick')}/`)
  await expect(page.getByTestId('captain-coins')).toHaveText('96')

  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Captains' }).click()
  await expect(page).toHaveURL(`${apex}/captains`)
  const row = page.getByTestId('standings-today').getByTestId('standing').filter({ hasText: name })
  await expect(row.getByTestId('standing-coins')).toHaveText('96')
})

test('has no captains\' table on a port', async ({ page }) => {
  const res = await page.goto(`${quay('saltwick')}/captains`)
  expect(res?.status()).toBe(404)
})
