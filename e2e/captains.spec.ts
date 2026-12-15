import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`
const saltwick = `http://saltwick.localhost:${port}`
const gullhaven = `http://gullhaven.localhost:${port}`

async function signOn(page: Page): Promise<string> {
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: `Sign on as ${name}` }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  return name
}

async function leakReport(page: Page) {
  await page.getByRole('button', { name: 'Ship\'s log' }).click()
  return page.getByTestId('leak-report')
}

test('signs on at a port, and shows the captain there and on no other host', async ({ page, context }) => {
  await page.goto(`${saltwick}/`)
  await expect(page.getByTestId('captain-ashore')).toContainText('No captain is signed on at this host.')

  // A reroll offers another name from the word lists.
  const first = (await page.getByTestId('captain-offer').textContent())!.trim()
  await page.getByRole('button', { name: 'Another name' }).click()
  await expect(page.getByTestId('captain-offer')).not.toHaveText(first)

  const name = await signOn(page)
  const aboard = page.getByTestId('captain-aboard')
  await expect(aboard).toContainText('Docked at Saltwick')
  await expect(page.getByTestId('captain-coins')).toHaveText('100')
  await expect(page.getByTestId('captain-hold')).toHaveText('0 of 20 units')
  await expect(aboard).toContainText('The hold is empty.')
  await expect(aboard).toContainText('Clear it, or open the game in another browser, and the captain is lost.')

  // The cookie is the host's alone: no Domain, so the browser keeps it to saltwick.localhost.
  const cookies = await context.cookies()
  expect(cookies).toHaveLength(1)
  expect(cookies[0]).toMatchObject({ name: 'captain', domain: 'saltwick.localhost', path: '/', httpOnly: true, sameSite: 'Lax' })
  expect(await context.cookies(gullhaven)).toEqual([])

  await page.reload()
  await expect(page.getByTestId('captain-name')).toHaveText(name)

  await page.goto(`${gullhaven}/`)
  await expect(page.getByTestId('captain-ashore')).toBeVisible()
  await expect(page.getByText(name)).toHaveCount(0)
})

test('passes the cookie check on every host while a captain is signed on', async ({ page }) => {
  await page.goto(`${saltwick}/`)
  await signOn(page)

  for (const host of [saltwick, gullhaven, `http://tidemoor.localhost:${port}`, apex]) {
    await page.goto(`${host}/`)
    const report = await leakReport(page)
    await expect(report.locator('[data-check="cookie"]')).toHaveAttribute('data-status', 'pass')
    await expect(report.locator('[data-check="payload"]')).toHaveAttribute('data-status', 'pass')
  }

  // The report signs on a captain of its own, never acting as the visitor's.
  await page.goto(`${saltwick}/`)
  await expect(page.getByTestId('captain-aboard')).toBeVisible()
})

test('shows the cookie check passing on every host on /leaks', async ({ page }) => {
  await page.goto(`${apex}/leaks`)
  const cells = page.locator('td[data-check="cookie"]')
  // The apex, www, the operator host and the eight seeded ports, the far
  // island on its own domain and the bay among them, and any port another
  // test founded.
  await expect(cells.nth(10)).toBeVisible()
  for (const cell of await cells.all())
    await expect(cell).toHaveAttribute('data-status', 'pass')
})

test('leaves the sea, and can sign on again under a new name', async ({ page, context }) => {
  await page.goto(`${saltwick}/`)
  const name = await signOn(page)

  await page.getByRole('button', { name: 'Leave the sea' }).click()
  const dialog = page.getByRole('dialog', { name: 'Leave the sea?' })
  await expect(dialog).toContainText(`${name} and their ship are removed for good.`)
  await dialog.getByRole('button', { name: 'Stay aboard' }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)

  await page.getByRole('button', { name: 'Leave the sea' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Leave the sea' }).click()
  await expect(page.getByTestId('captain-ashore')).toBeVisible()
  expect(await context.cookies()).toEqual([])

  await signOn(page)
})
