import type { Locator } from '@playwright/test'
import { port } from '../playwright.config'
import { expect, test, translator } from './fixtures'

async function expectVisibleFocus(control: Locator) {
  await expect(control).toBeFocused()
  await expect(control).toBeInViewport({ ratio: 1 })
  await expect(control).toHaveCSS('outline-style', 'solid')
}

test('keeps the log and sign-on reachable by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.route('**/api/leaks', route => route.fulfill({
    json: {
      host: 'gullhaven.localhost',
      port: 'gullhaven',
      checkedAt: '2026-12-01T12:00:00.000Z',
      checks: ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'].map(id => ({ id, status: 'pass', detail: 'Passed.' })),
    },
  }))
  await page.goto(`http://gullhaven.localhost:${port}/`)
  const t = translator('en')
  const name = (await page.getByTestId('captain-offer').innerText()).trim()
  const signOn = page.getByRole('button', { name: t('captain.signOn.action', { captain: name }) })
  await expect(signOn).toBeInViewport({ ratio: 1 })
  await expect(signOn).toHaveText(t('captain.signOn.button'))

  const trigger = page.getByRole('button', { name: 'Ship\'s log' })
  await expect(trigger).toHaveAttribute('lang', 'en')
  await trigger.press('Enter')
  const log = page.getByRole('dialog')
  await expect(log).toHaveAttribute('lang', 'en')
  const close = log.getByRole('button', { name: 'Close' })
  const run = log.getByRole('button', { name: 'Run live checks' })
  await expectVisibleFocus(close)
  await page.keyboard.press('Tab')
  await expectVisibleFocus(run)
  await page.keyboard.press('Enter')
  await expect(log.getByText(/^Live checks ·/)).toBeVisible()
  await expectVisibleFocus(run)
  await page.keyboard.press('Shift+Tab')
  await expectVisibleFocus(close)
  await page.keyboard.press('Shift+Tab')
  await expectVisibleFocus(log.getByRole('link', { name: 'Full leak report' }))
  await log.getByText('Guides to these fields').press('Enter')
  await page.keyboard.press('Tab')
  await expectVisibleFocus(log.getByRole('link', { name: 'Host', exact: true }))
  await page.keyboard.press('Escape')
  await expectVisibleFocus(trigger)

  await page.keyboard.press('Tab')
  await expectVisibleFocus(page.getByRole('link', { name: t('tides.title') }))
  await page.keyboard.press('Tab')
  await expectVisibleFocus(page.getByRole('button', { name: t('captain.signOn.reroll') }))
  await page.keyboard.press('Tab')
  await expectVisibleFocus(signOn)
  await page.keyboard.press('Enter')
  await expectVisibleFocus(page.getByTestId('captain-name'))
  await page.keyboard.press('Tab')
  await expectVisibleFocus(page.getByTestId('captain-market'))
  await page.keyboard.press('Tab')
  const sail = page.getByRole('link', { name: t('captain.sail'), exact: true })
  await expectVisibleFocus(sail)
  await sail.press('Enter')
  await expect(page.getByRole('heading', { name: t('captain.destinations') })).toBeFocused()
  // Sign-on starts the directory request. The heading can receive focus while the list loads.
  const destination = page.getByRole('button', { name: t('captain.sailTo', { port: 'Saltwick' }) })
  await expect(destination).toBeEnabled()
  await page.keyboard.press('Tab')
  await expectVisibleFocus(destination)
})
