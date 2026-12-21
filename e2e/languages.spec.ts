import type { Page } from '@playwright/test'
import type { FoundingRequest, FoundingResponse } from '../shared/types/harbour-office'
import { freeAnchorages } from '../shared/utils/harbour-office'
import { PORT_NAME_HEADS, PORT_NAME_TAILS } from '../shared/utils/port-names'
import { expect, test, translator, hydrated, openShipsLog } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`
const kelpford = quay('kelpford')
const tidemoor = quay('tidemoor')

const de = translator('de')
const fr = translator('fr')
const en = translator('en')

/**
 * What the game says in English on the pages these tests open, none of which
 * a German or French page may show, not even for a moment before it hydrates.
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

async function signOn(page: Page, at: string, t: typeof de): Promise<string> {
  await page.goto(`${at}/`)
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: t('captain.signOn.action', { captain: name }) }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  return name
}

test('speaks German on a German port from the first paint, and French once the ship sails to a French one', async ({ page }) => {
  await recordTexts(page)
  await signOn(page, kelpford, de)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${kelpford}/`)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', de('quay.description', { port: 'Kelpford' }))
  await expect(page.getByText(de('quay.kicker'), { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: de('common.producedHere') })).toBeVisible()
  await expect(page.getByTestId('captain-voyages')).toHaveText(`12 ${de('common.ofTotal', { total: 12 })}`)
  await noEnglishShown(page)

  // The market renders on the server, and stays German after hydration.
  await page.getByTestId('captain-market').click()
  await expect(page).toHaveURL(`${kelpford}/market`)
  await expect(page.getByTestId('tavern').getByRole('heading')).toHaveText(de('tavern.title'))
  await expect(page.getByRole('heading', { name: de('common.ledger') })).toBeVisible()
  await noEnglishShown(page)

  // The ship's log stays English: it is for developers, and links to English guides.
  await openShipsLog(page)
  await expect(page.getByText('Deutsch', { exact: true })).toBeVisible()
  await page.getByText('Resolver and canonical site').click()
  await expect(page.getByText(kelpford, { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  // Sailing to Tidemoor switches the interface to French.
  await page.getByRole('link', { name: de('common.backToQuay') }).click()
  await page.getByRole('button', { name: de('captain.sailTo', { port: 'Tidemoor' }) }).click()
  await expect(page).toHaveURL(`${tidemoor}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.getByTestId('captain-whereabouts')).toHaveText(fr('captain.dockedAt', { port: 'Tidemoor' }))
  await expect(page.getByTestId('captain-market')).toHaveText(fr('captain.openMarket'))
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${tidemoor}/`)
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', fr('quay.description', { port: 'Tidemoor' }))
  await expect(page.getByText(de('quay.kicker'), { exact: true })).toHaveCount(0)
  await noEnglishShown(page)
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
  // Founded through the harbour office's API, retrying if another worker takes the same name or spot.
  let founded: { slug: string, url: string } | undefined
  for (let attempt = 0; attempt < 5; attempt++) {
    const sea = await (await page.request.get(`${apex}/api/ports`)).json() as { public: { slug: string, chart: { x: number, y: number }, founded?: true } }[]
    const taken = new Set(sea.map(entry => entry.public.slug))
    const names = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail)).filter(name => !taken.has(name))
    // Leave (60, 60) free for founding.spec.ts's explicit chart-click anchorage test.
    const spots = freeAnchorages(sea.filter(entry => !entry.public.founded).map(entry => entry.public.chart), sea.filter(entry => entry.public.founded).map(entry => entry.public.chart))
      .filter(spot => spot.x !== 60 || spot.y !== 60)
    const founding: FoundingRequest = {
      name: names[Math.floor(Math.random() * names.length)]!,
      chart: spots[Math.floor(Math.random() * spots.length)]!,
      produces: ['tea', 'timber'],
      wants: ['salt', 'fish'],
      flag: '#047857',
      language: 'de',
      fee: 2,
    }
    const res = await page.request.post(`${apex}/api/harbour-office`, { data: founding, headers: { origin: apex } })
    if (res.status() === 201) {
      founded = { slug: founding.name, url: (await res.json() as FoundingResponse).url }
      break
    }
    expect(res.status()).toBe(409)
  }
  expect(founded).toBeDefined()

  await recordTexts(page)
  await page.goto(founded!.url)
  await expect(page).toHaveURL(`${quay(founded!.slug)}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await page.getByRole('link', { name: de('harbourMaster.open') }).click()
  await expect(page).toHaveURL(`${quay(founded!.slug)}/dashboard`)
  await expect(page.getByText(de('dashboard.kicker'), { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: de('dashboard.settings.save') })).toBeVisible()
  await expect(page.getByTestId('dashboard-ledger-empty')).toHaveText(de('common.noTrade'))
  await noEnglishShown(page)
})
