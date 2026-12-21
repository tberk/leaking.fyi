import type { APIRequestContext, Page } from '@playwright/test'
import { expect, test, translator, openShipsLog, runLiveChecks } from './fixtures'
import type { TicketClaims } from '../server/utils/docking-tickets'
import { deriveTicketKey, signTicket } from '../server/utils/docking-tickets'
import { port, seaSecret } from '../playwright.config'

const apex = `http://localhost:${port}`
const quay = (id: string) => `http://${id}.localhost:${port}`
const saltwick = quay('saltwick')
const gullhaven = quay('gullhaven')
const tidemoor = quay('tidemoor')

// Gullhaven speaks Dutch, and Tidemoor French; Saltwick speaks English.
const nl = translator('nl')
const fr = translator('fr')

async function signOn(page: Page): Promise<string> {
  await page.goto(`${saltwick}/`)
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: `Sign on as ${name}` }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  return name
}

function requestTicket(request: APIRequestContext, from: string, to: string) {
  return request.post(`${quay(from)}/api/voyage`, { headers: { 'x-port-id': from }, data: { to } })
}

/** Asks a port for a docking ticket with the browser's own cookies, and returns the URL to take it to. */
async function ticketUrl(request: APIRequestContext, from: string, to: string): Promise<string> {
  const res = await requestTicket(request, from, to)
  expect(res.status()).toBe(201)
  return (await res.json() as { url: string }).url
}

function claimsOf(url: string): TicketClaims {
  const ticket = new URL(url).searchParams.get('ticket')!
  return JSON.parse(Buffer.from(ticket.split('.')[1]!, 'base64url').toString('utf8')) as TicketClaims
}

test('sails from port to port, docking on each host with a cookie of its own', async ({ page, context }) => {
  const name = await signOn(page)
  await expect(page.getByTestId('captain-voyages')).toHaveText('12 of 12')
  await expect(page.getByTestId('sea-map-ship')).toHaveAttribute('aria-label', 'Your ship, docked at Saltwick')

  const sail = page.getByRole('button', { name: 'Sail to Gullhaven' })
  await expect(sail).toBeEnabled()
  const chart = page.getByTestId('captain-ship').getByRole('group', { name: /ship/ })
  expect((await sail.boundingBox())!.y).toBeLessThan((await chart.boundingBox())!.y)
  await sail.click()
  // The ticket is swapped at /dock, which sends the browser on to the quay.
  await expect(page).toHaveURL(`${gullhaven}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'nl')
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText(nl('captain.dockedAt', { port: 'Gullhaven' }))
  await expect(page.getByTestId('captain-coins')).toHaveText('94')
  await expect(page.getByTestId('captain-voyages')).toHaveText(`11 ${nl('common.ofTotal', { total: 12 })}`)
  await expect(page.getByTestId('sea-map-ship')).toHaveAttribute('aria-label', nl('map.shipDocked', { port: 'Gullhaven' }))

  // Two hosts, two cookies, each kept to its own host.
  const cookies = await context.cookies()
  expect(cookies.map(cookie => cookie.domain).sort()).toEqual(['gullhaven.localhost', 'saltwick.localhost'])
  for (const cookie of cookies)
    expect(cookie).toMatchObject({ name: 'captain', path: '/', httpOnly: true, sameSite: 'Lax' })
  expect(await context.cookies(tidemoor)).toEqual([])

  // The port it left knows the captain, and sees the ship elsewhere.
  await page.goto(`${saltwick}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('Docked at Gullhaven')
  await expect(page.getByTestId('captain-ship')).toContainText('Your ship lies at Gullhaven.')
  await expect(page.getByRole('button', { name: /^Sail to/ })).toHaveCount(0)
  await page.getByRole('link', { name: 'To Gullhaven' }).click()
  await expect(page).toHaveURL(`${gullhaven}/`)

  await page.getByRole('button', { name: nl('captain.sailTo', { port: 'Tidemoor' }) }).click()
  await expect(page).toHaveURL(`${tidemoor}/`)
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.getByTestId('captain-whereabouts')).toHaveText(fr('captain.dockedAt', { port: 'Tidemoor' }))
  await expect(page.getByTestId('captain-coins')).toHaveText('89')
  await expect(page.getByTestId('captain-voyages')).toHaveText(`10 ${fr('common.ofTotal', { total: 12 })}`)
})

for (const missing of [false, true]) {
  test(`refreshes a stale market after docking elsewhere with ${missing ? 'a missing' : 'a known'} destination`, async ({ page }) => {
    await signOn(page)
    await expect(page.getByTestId('sea-map-ship')).toBeVisible()
    let reads = 0
    await page.route(`${saltwick}/api/ports`, (route) => {
      reads++
      return missing ? route.fulfill({ json: [] }) : route.continue()
    })
    await page.getByTestId('captain-market').click()
    const buy = page.locator('[data-good="salt"] [data-trade="buy"]')
    await expect(buy).toBeEnabled()
    expect(reads).toBe(0)

    // Dock outside the page, leaving the original board open.
    const url = await ticketUrl(page.request, 'saltwick', 'gullhaven')
    expect((await page.request.get(url)).url()).toBe(`${gullhaven}/`)
    const directory = page.waitForResponse(`${saltwick}/api/ports`)
    await buy.click()
    await directory
    const closed = page.getByTestId('market-closed')
    await expect(closed).toHaveAttribute('data-reason', 'elsewhere')
    await expect(page.getByTestId('market-board')).toHaveCount(0)
    await expect(closed).toContainText(`Your ship lies at ${missing ? '—' : 'Gullhaven'}`)
    if (missing)
      await expect(closed.getByRole('link')).toHaveCount(1)
    else
      await expect(closed.getByRole('link', { name: 'To Gullhaven' })).toHaveAttribute('href', `${gullhaven}/`)
    expect(reads).toBe(1)
  })
}

test('keeps the ship in one place: at sea, the port it left has no ship to send', async ({ page }) => {
  await signOn(page)
  const url = await ticketUrl(page.request, 'saltwick', 'gullhaven')

  await page.reload()
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('At sea, bound for Gullhaven')
  await expect(page.getByTestId('sea-map-ship')).toHaveAttribute('aria-label', 'Your ship, at sea from Saltwick to Gullhaven')
  await expect(page.getByRole('button', { name: /^Sail to/ })).toHaveCount(0)
  expect((await requestTicket(page.request, 'saltwick', 'tidemoor')).status()).toBe(409)

  // The destination does not have the ship either until the ticket is used.
  await page.goto(`${gullhaven}/`)
  await expect(page.getByTestId('captain-ashore')).toBeVisible()

  await page.goto(url)
  await expect(page).toHaveURL(`${gullhaven}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText(nl('captain.dockedAt', { port: 'Gullhaven' }))
  expect((await requestTicket(page.request, 'saltwick', 'tidemoor')).status()).toBe(409)
})

test('turns away a ticket that is replayed, tampered with or taken to another host', async ({ page }) => {
  await signOn(page)
  const url = await ticketUrl(page.request, 'saltwick', 'gullhaven')

  // Another host than the one the ticket names.
  const elsewhere = new URL(url)
  elsewhere.host = new URL(tidemoor).host
  let res = await page.goto(elsewhere.href)
  expect(res?.status()).toBe(403)
  // On to a page whose address holds the reason, and not the ticket.
  await expect(page).toHaveURL(`${tidemoor}/turned-away?reason=elsewhere&from=saltwick`)
  await expect(page.getByTestId('error-title')).toHaveText(fr('turnedAway.title'))
  await expect(page.getByText(fr('turnedAway.docking.elsewhere'))).toBeVisible()

  // A ticket with its claims changed.
  const tampered = new URL(url)
  const [prefix, payload, signature] = tampered.searchParams.get('ticket')!.split('.')
  const claims = JSON.parse(Buffer.from(payload!, 'base64url').toString('utf8')) as TicketClaims
  tampered.searchParams.set('ticket', `${prefix}.${Buffer.from(JSON.stringify({ ...claims, expiresAt: claims.expiresAt + 3600 })).toString('base64url')}.${signature}`)
  res = await page.goto(tampered.href)
  expect(res?.status()).toBe(400)
  await expect(page).toHaveURL(`${gullhaven}/turned-away?reason=invalid`)
  await expect(page.getByText(nl('turnedAway.docking.invalid'))).toBeVisible()

  // The ticket itself docks once.
  await page.goto(url)
  await expect(page).toHaveURL(`${gullhaven}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText(nl('captain.dockedAt', { port: 'Gullhaven' }))
  res = await page.goto(url)
  expect(res?.status()).toBe(409)
  await expect(page).toHaveURL(`${gullhaven}/turned-away?reason=used`)
  await expect(page.getByText(nl('turnedAway.docking.used'))).toBeVisible()
  expect(res?.request().redirectedFrom()?.url()).toBe(url)
  expect((await res?.request().redirectedFrom()?.response())?.headers()['referrer-policy']).toBe('no-referrer')
})

test('turns away an expired ticket, and the port the ship left hands out another', async ({ page }) => {
  await signOn(page)
  const url = await ticketUrl(page.request, 'saltwick', 'gullhaven')
  const expired = new URL(url)
  const claims = claimsOf(url)
  expired.searchParams.set('ticket', signTicket({ ...claims, expiresAt: Math.floor(Date.now() / 1000) - 1 }, deriveTicketKey(seaSecret)))

  const res = await page.goto(expired.href)
  expect(res?.status()).toBe(410)
  await expect(page).toHaveURL(`${gullhaven}/turned-away?reason=expired&from=saltwick`)
  await expect(page.getByText(nl('turnedAway.docking.expired'))).toBeVisible()
  await page.getByRole('link', { name: nl('turnedAway.back', { port: 'Saltwick' }) }).click()

  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('At sea, bound for Gullhaven')
  await expect(page.getByTestId('captain-voyages')).toHaveText('11 of 12')
  await page.getByRole('button', { name: 'Dock at Gullhaven' }).click()
  await expect(page).toHaveURL(`${gullhaven}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText(nl('captain.dockedAt', { port: 'Gullhaven' }))
  // The voyage counted once.
  await expect(page.getByTestId('captain-voyages')).toHaveText(`11 ${nl('common.ofTotal', { total: 12 })}`)
})

test('refuses the 13th voyage of the day', async ({ page }) => {
  await signOn(page)
  let at = 'saltwick'
  for (let i = 0; i < 12; i++) {
    const to = at === 'saltwick' ? 'gullhaven' : 'saltwick'
    const res = await page.request.get(await ticketUrl(page.request, at, to), { maxRedirects: 0 })
    expect(res.status()).toBe(303)
    at = to
  }

  await page.goto(`${saltwick}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('Docked at Saltwick')
  await expect(page.getByTestId('captain-voyages')).toHaveText('0 of 12')
  await expect(page.getByTestId('captain-ship')).toContainText('No voyages are left today.')
  await expect(page.getByRole('button', { name: 'Sail to Gullhaven' })).toBeDisabled()
  await page.getByTestId('captain-market').click()
  await expect(page.getByTestId('market-board')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sail', exact: true })).toHaveCount(0)
  expect((await requestTicket(page.request, 'saltwick', 'gullhaven')).status()).toBe(403)
})

test('passes the leak report on every host while a ship is at sea', async ({ page }) => {
  await signOn(page)
  await ticketUrl(page.request, 'saltwick', 'gullhaven')

  for (const host of [saltwick, gullhaven, tidemoor, apex]) {
    await page.goto(`${host}/`)
    await openShipsLog(page)
    const report = await runLiveChecks(page)
    for (const check of ['cache', 'payload', 'cookie'])
      await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
  }

  await page.goto(`${apex}/leaks`)
  await expect(page.getByTestId('leaks-verdict')).toContainText('All isolation checks passed')
  for (const cell of await page.locator('td[data-check="cookie"], td[data-check="payload"], td[data-check="cache"]').all())
    await expect(cell).toHaveAttribute('data-status', 'pass')
})
