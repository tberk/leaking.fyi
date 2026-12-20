import type { Page } from '@playwright/test'
import { expect, test as base } from '@playwright/test'
import { waitBeforeMidnight } from '../test/midnight'

export { expect }

/**
 * Playwright's `test`, which never starts a test that could run across
 * midnight UTC, when the captain's day would turn halfway through it: it
 * waits until midnight has passed, and the test's timeout grows by the wait.
 */
export const test = base.extend<{ clearOfMidnight: undefined }>({
  clearOfMidnight: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use, testInfo) => {
      const wait = waitBeforeMidnight(testInfo.timeout)
      if (wait) {
        testInfo.setTimeout(testInfo.timeout + wait)
        await new Promise(resolve => setTimeout(resolve, wait))
      }
      await use(undefined)
    },
    { auto: true },
  ],
})

// What a port's pages say, in its language.
export { describeTrade } from '../app/utils/sea-text'
export { translator } from '../test/i18n'

/**
 * Waits until Nuxt has hydrated the page: a click before then never reaches
 * Vue, and what is typed into a server-rendered form is lost.
 */
export async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const app = (document.querySelector('#__nuxt') as { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } } | null)?.__vue_app__
    return app?.$nuxt?.isHydrating === false
  })
}

/** Opens the ship's log of the page, once the page is hydrated. */
export async function openShipsLog(page: Page): Promise<void> {
  await hydrated(page)
  await page.getByRole('banner').getByRole('button', { name: 'Ship\'s log' }).click()
}

/** Wait for the manual result so a stored check cannot satisfy the assertion. */
export async function runLiveChecks(page: Page) {
  await page.getByRole('button', { name: 'Run live checks' }).click()
  await expect(page.getByText(/^Live checks ·/)).toBeVisible()
  return page.getByTestId('leak-report')
}
