import { expect, test } from '@playwright/test'
import { port } from '../playwright.config'

// Chromium resolves `*.localhost` to the loopback address, so every port has a
// host of its own without a hosts file.
test('shows the apex on localhost', async ({ page }) => {
  await page.goto(`http://localhost:${port}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('leaking.fyi')
  await expect(page.getByTestId('tenancy')).toHaveText(`apex · localhost`)
})

test('shows a port on its own subdomain', async ({ page }) => {
  await page.goto(`http://saltwick.localhost:${port}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('saltwick')
  await expect(page).toHaveTitle('saltwick · leaking.fyi')
})
