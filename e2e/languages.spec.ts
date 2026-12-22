import type { Page } from '@playwright/test'
import { foundPort } from './found-port'
import { expect, test, translator, hydrated, openShipsLog, signOn } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`

const de = translator('de')
const en = translator('en')

/**
 * What the game says in English on the pages these tests open, none of which
 * a German page may show, not even for a moment before it hydrates.
 */
const ENGLISH = [
  'quay.kicker', 'common.producedHere', 'quay.market.title', 'common.backToChart', 'captain.yours', 'captain.signOn.name',
  'captain.signOn.reroll', 'common.voyagesLeft', 'common.hold', 'captain.openMarket', 'market.kicker', 'market.fee',
  'tavern.title', 'market.howPricesMove', 'common.ledger', 'dashboard.kicker', 'dashboard.fees.title', 'dashboard.settings.save',
  'dashboard.close.title', 'frame.noHost', 'events.todayLabel',
].map(key => en(key))

/**
 * Keeps every text the page shows from its first paint on, as the document is
 * parsed and as Vue hydrates and renders, in `window.__texts`.
 */
async function recordTexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[] = []
    ;(window as unknown as { __texts: string[] }).__texts = seen
    const keep = (node: Node) => {
      const text = node.textContent?.trim()
      if (text)
        seen.push(text)
    }
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData')
          keep(mutation.target)
        for (const node of mutation.addedNodes)
          keep(node)
        if (mutation.type === 'attributes' && mutation.target instanceof Element)
          seen.push(mutation.target.getAttribute(mutation.attributeName!) ?? '')
      }
    }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'title', 'lang'] })
  })
}

/** Asserts that no English text of the game was shown since the page started loading. */
async function noEnglishShown(page: Page): Promise<void> {
  await hydrated(page)
  await page.waitForLoadState('networkidle')
  const seen = await page.evaluate(() => (window as unknown as { __texts: string[] }).__texts)
  expect(seen.length).toBeGreaterThan(0)
  for (const english of ENGLISH)
    expect(seen.filter(text => text.includes(english)), english).toEqual([])
}

test('labels a German destination before sailing and renders it in German from first paint', async ({ page }) => {
  const { port: { public: { slug, name } } } = await foundPort(page, 'de')
  const destination = quay(slug)
  await page.goto(apex)
  await expect(page.getByTestId('founded-ports')).toContainText(`${name} · Deutsch`)
  await signOn(page, quay('saltwick'))
  const choices = page.getByTestId('founded-destinations')
  await choices.getByRole('combobox').click()
  await page.getByRole('option', { name: `${name} · Deutsch` }).click()
  await recordTexts(page)
  await choices.getByRole('button', { name: `Sail to ${name}` }).click()
  await expect(page).toHaveURL(`${destination}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${destination}/`)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', de('quay.description', { port: name }))
  await expect(page.getByText(de('quay.kicker'), { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: de('common.producedHere') })).toBeVisible()
  await expect(page.getByTestId('captain-voyages')).toHaveText(`11 ${de('common.ofTotal', { total: 12 })}`)
  await noEnglishShown(page)

  // The market renders on the server, and stays German after hydration.
  await page.getByTestId('captain-market').click()
  await expect(page).toHaveURL(`${destination}/market`)
  await expect(page.getByTestId('tavern').getByRole('heading')).toHaveText(de('tavern.title'))
  await expect(page.getByRole('heading', { name: de('common.ledger') })).toBeVisible()
  await noEnglishShown(page)

  // The ship's log stays English: it is for developers, and links to English guides.
  await openShipsLog(page)
  await expect(page.getByText('Deutsch', { exact: true })).toBeVisible()
  await page.getByText('Resolver and canonical site').click()
  await expect(page.getByText(destination, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
})

test('speaks English on the apex, on an English port and in uncharted waters', async ({ page }) => {
  // The browser loads a language's messages from the page's own host, which
  // must answer them even where no port is.
  const messages: number[] = []
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/_i18n/'))
      messages.push(response.status())
  })

  await page.goto(`${apex}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.goto(`${quay('brinmouth')}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByText('The quay', { exact: true })).toBeVisible()

  await page.goto(`${quay('nowhere')}/`)
  await hydrated(page)
  await page.waitForLoadState('networkidle')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByTestId('error-title')).toHaveText('Uncharted waters')
  await expect(page).toHaveTitle('Uncharted waters · leaking.fyi')
  expect(messages.length).toBeGreaterThan(0)
  expect(messages.every(status => status === 200)).toBe(true)
})

test('runs a German founded port\'s dashboard in German', async ({ page }) => {
  const { url, port: { public: { slug } } } = await foundPort(page, 'de')
  await recordTexts(page)
  await page.goto(url)
  await expect(page).toHaveURL(`${quay(slug)}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await page.getByRole('link', { name: de('harbourMaster.open') }).click()
  await expect(page).toHaveURL(`${quay(slug)}/dashboard`)
  await expect(page.getByText(de('dashboard.kicker'), { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: de('dashboard.settings.save') })).toBeVisible()
  await expect(page.getByTestId('dashboard-ledger-empty')).toHaveText(de('common.noTrade'))
  await noEnglishShown(page)
})
