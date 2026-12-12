import { expect, test } from '@playwright/test'
import { port } from '../playwright.config'

// Chromium resolves `*.localhost` to the loopback address, so every port has a
// host of its own without a hosts file.
const apex = `http://localhost:${port}`
const saltwick = `http://saltwick.localhost:${port}`

test('charts the seeded ports on the apex', async ({ page }) => {
  await page.goto(`${apex}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every ship leaks. No port does.')
  await expect(page).toHaveTitle('leaking.fyi')
  for (const name of ['Saltwick', 'Gullhaven', 'Tidemoor'])
    await expect(page.getByRole('link', { name: new RegExp(`^${name}`) }).first()).toBeVisible()
})

test('sails from the chart to a port on its own host', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: /^Saltwick/ }).last().click()
  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saltwick')
  await expect(page).toHaveTitle('Saltwick · leaking.fyi')
  await expect(page.locator('html')).toHaveAttribute('style', /--flag:\s*#c2410c/)

  await page.getByRole('link', { name: 'Back to the sea chart' }).click()
  await expect(page).toHaveURL(`${apex}/`)
})

test('shows uncharted waters on a subdomain that is no port', async ({ page }) => {
  const res = await page.goto(`http://nowhere.localhost:${port}/`)
  expect(res?.status()).toBe(404)
  await expect(page.getByTestId('error-title')).toHaveText('Uncharted waters')
  await page.getByRole('link', { name: 'To the sea chart' }).click()
  await expect(page).toHaveURL(`${apex}/`)
})
