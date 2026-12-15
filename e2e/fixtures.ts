import { test as base } from '@playwright/test'
import { waitBeforeMidnight } from '../test/midnight'

export { expect } from '@playwright/test'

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
