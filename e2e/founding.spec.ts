import { expect, test, hydrated, openShipsLog, runLiveChecks } from './fixtures'
import { port } from '../playwright.config'
import { PORT_NAME_HEADS, PORT_NAME_TAILS } from '../shared/utils/port-names'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`
const saltwick = quay('saltwick')

test('founds a port on the apex, takes office on its host, and a captain sails there and trades', async ({ page, browser }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Found a port' }).click()
  await expect(page).toHaveURL(`${apex}/found`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The harbour office')
  await expect(page.getByTestId('found-abandonment')).toContainText('A port where no ship trades for 24 hours is abandoned')
  await hydrated(page)

  // Every pick is offered; the founder changes some of them.
  await page.getByRole('button', { name: 'Another name' }).click()
  const offer = page.getByTestId('found-name')
  const slug = (await offer.getAttribute('data-port-slug'))!
  const name = (await offer.textContent())!.trim()
  expect(name).toBe(slug.charAt(0).toUpperCase() + slug.slice(1))
  await page.getByText('Customize your port').click()
  const produces = page.getByTestId('found-produces')
  for (const good of ['salt', 'fish', 'wool', 'iron']) {
    if (await produces.locator(`[data-good="${good}"]`).getAttribute('aria-pressed') === 'true')
      await produces.locator(`[data-good="${good}"]`).click()
  }
  await produces.locator('[data-good="wool"]').click()
  await produces.locator('[data-good="iron"]').click()
  const wants = page.getByTestId('found-wants')
  await expect(wants.locator('[data-good="wool"]')).toBeDisabled()
  for (const good of ['salt', 'fish', 'timber', 'tea']) {
    if (await wants.locator(`[data-good="${good}"]`).getAttribute('aria-pressed') === 'true')
      await wants.locator(`[data-good="${good}"]`).click()
  }
  await wants.locator('[data-good="salt"]').click()
  await wants.locator('[data-good="fish"]').click()
  await page.getByRole('radio', { name: 'Teal' }).check({ force: true })

  await page.getByText('Customize your port').click()
  const settings = page.getByTestId('found-settings')
  await expect(settings).toContainText('Wool, Iron')
  await expect(settings).toContainText('Salt, Fish')
  await expect(settings).toContainText('Teal')

  // Tapping the chart anchors at the nearest free spot.
  const chart = page.locator('svg').filter({ has: page.getByTestId('sea-map-anchorages') })
  const box = (await chart.boundingBox())!
  await chart.click({ position: { x: box.width * 0.06, y: box.height * 0.1 } })
  const planned = page.getByTestId('sea-map-planned')
  await expect(planned).toHaveAttribute('data-chart-x', '60')
  await expect(planned).toHaveAttribute('data-chart-y', '60')

  await page.getByRole('button', { name: `Found ${name}` }).click()

  // The founder lands on the new port's host as its harbour master.
  await expect(page).toHaveURL(`${quay(slug)}/`)
  const id = (await page.locator('html').getAttribute('data-port'))!
  expect(id).toBeTruthy()
  expect(id).not.toBe(slug)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)
  await expect(page.getByTestId('quay-scene')).toBeVisible()
  await expect(page.getByTestId('harbour-master')).toContainText(`You are the harbour master of ${name}`)
  const cookies = await page.context().cookies(quay(slug))
  expect(cookies.map(cookie => cookie.name)).toContain('harbourmaster')
  expect(await page.context().cookies(saltwick)).toEqual([])

  // The ship's log says the lookup resolver found it, and that nothing leaks.
  await openShipsLog(page)
  await expect(page.getByTestId('resolution-matched-by')).toHaveText('The lookup resolver')
  const report = await runLiveChecks(page)
  for (const check of ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'])
    await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
  await page.keyboard.press('Escape')

  // It is on the chart at once.
  await page.goto(`${apex}/`)
  await expect(page.locator(`[data-chart-port="${id}"]`)).toBeVisible()
  await expect(page.getByTestId('founded-ports').locator(`[data-founded-port="${id}"]`)).toHaveText(name)

  // A captain, in a browser of their own, sails there from Saltwick and trades.
  const captain = await (await browser.newContext()).newPage()
  await captain.goto(`${saltwick}/`)
  const captainOffer = captain.getByTestId('captain-offer')
  await expect(captainOffer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  await captain.getByRole('button', { name: `Sign on as ${(await captainOffer.textContent())!.trim()}` }).click()
  await expect(captain.getByTestId('captain-coins')).toHaveText('100')
  const destinations = captain.getByTestId('founded-destinations')
  await destinations.getByRole('combobox').click()
  await captain.getByRole('option', { name }).click()
  await destinations.getByRole('button', { name: `Sail to ${name}` }).click()
  await expect(captain).toHaveURL(`${quay(slug)}/`)
  await expect(captain.getByTestId('harbour-master')).toHaveCount(0)
  await expect(captain.getByTestId('captain-coins')).toHaveText('95')

  await captain.getByTestId('captain-market').click()
  await expect(captain).toHaveURL(`${quay(slug)}/market`)
  await expect(captain.getByTestId('market-fee')).toHaveText('5 coins')
  const tavern = captain.getByTestId('tavern')
  await expect(tavern).toBeVisible()
  await expect(captain.getByTestId('rumour')).toHaveCount(0)
  await hydrated(captain)
  const ironCard = captain.getByTestId('market-board').locator('[data-good="iron"]')
  const input = ironCard.getByRole('spinbutton')
  await input.fill('3')
  await input.press('Enter')
  await expect(input).toHaveValue('3')
  await ironCard.locator('[data-trade="buy"]').click()
  await expect(captain.getByTestId('market-success')).toContainText('Bought 3 iron for')
  await expect(captain.getByTestId('market-ledger').locator('li').first()).toContainText('Bought 3 iron')
  await captain.context().close()
})

test('leaves a name that was never founded uncharted waters', async ({ page, request }) => {
  const ports = await (await request.get(`${apex}/api/ports`)).json() as { public: { slug: string } }[]
  const never = PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail)).findLast(name => !ports.some(entry => entry.public.slug === name))!
  const res = await page.goto(`${quay(never)}/`)
  expect(res?.status()).toBe(404)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Uncharted waters')
})

test('keeps the harbour office from a port', async ({ page }) => {
  const res = await page.goto(`${saltwick}/found`)
  expect(res?.status()).toBe(404)
})

test('founds the proposed port from a phone without opening customization', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`${apex}/found`)
  await hydrated(page)
  const offer = page.getByTestId('found-name')
  const slug = (await offer.getAttribute('data-port-slug'))!
  const name = (await offer.innerText()).trim()
  await expect(page.getByTestId('found-settings')).toContainText('English')
  await expect(page.getByTestId('found-settings')).toContainText('5 coins')
  await expect(page.getByTestId('found-produces')).toBeHidden()
  const submit = page.getByRole('button', { name: `Found ${name}` })
  await expect(submit).toBeInViewport({ ratio: 1 })
  await submit.click()
  await expect(page).toHaveURL(`${quay(slug)}/`)
  await expect(page.getByTestId('harbour-master')).toContainText(name)
})
