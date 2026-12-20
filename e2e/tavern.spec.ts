import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'
import { seededPorts } from '../server/data/sea'
import type { RumourSubject } from '../server/utils/economy'
import { rumourSubject } from '../server/utils/economy'
import { deriveSeaKey } from '../server/utils/sea-secret'
import { port, seaEvent, seaSecret, seaSeedDay } from '../playwright.config'

const quay = (id: string) => `http://${id}.localhost:${port}`
const ports = seededPorts.map(entry => entry.id)
const nameOf = (id: string) => seededPorts.find(entry => entry.id === id)!.public.name

async function signOn(page: Page, at: string): Promise<void> {
  await page.goto(`${at}/`)
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: `Sign on as ${name}` }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)
}

/**
 * A port whose pages speak English, as this test reads them, and whose
 * tavern tells of a port a ship can sail to and whose price no other test
 * moves: not the blockaded Foamwell, and not
 * the wool that the market test trades in Kelpford and Brinmouth. The server draws every day's
 * rumours from the pinned seed day, so this is the same port on any date.
 */
function startingPort(): { start: string, subject: RumourSubject } {
  expect(seaEvent).toBe('blockade:foamwell')
  const seed = deriveSeaKey(seaSecret, 'day-seed')
  const english = seededPorts.filter(entry => entry.public.language === 'en').map(entry => entry.id)
  for (const start of english) {
    const subject = rumourSubject(seed, seaSeedDay, start, ports)!
    if (subject.port !== 'foamwell' && !(subject.good === 'wool' && ['kelpford', 'brinmouth'].includes(subject.port)))
      return { start, subject }
  }
  throw new Error(`No tavern tells of a port this test can sail to on the seed day ${seaSeedDay}: pin another.`)
}

test('hears a rumour in one port\'s tavern, and finds the price it told of in the other', async ({ page }) => {
  const { start, subject } = startingPort()
  await signOn(page, quay(start))
  await page.getByTestId('captain-market').click()
  await expect(page).toHaveURL(`${quay(start)}/market`)

  const tavern = page.getByTestId('tavern')
  await expect(tavern).toBeVisible()
  await expect(page.getByTestId('rumour-age')).toHaveText('heard just now')
  const rumour = page.getByTestId('rumour')
  const about = (await rumour.getAttribute('data-rumour-port'))!
  const good = (await rumour.getAttribute('data-rumour-good'))!
  const side = (await rumour.getAttribute('data-rumour-side'))!
  const price = (await rumour.getAttribute('data-rumour-price'))!
  expect(about).not.toBe(start)
  // The server drew the rumour from the pinned seed day, not from the date.
  expect({ port: about, good, side }).toEqual(subject)
  await expect(rumour).toContainText(`At ${nameOf(about)}, `)
  await expect(tavern).not.toContainText('blockade')
  await expect(tavern.locator('code')).toBeHidden()
  await tavern.getByText('How it works').press('Enter')
  await expect(tavern.locator('code')).toBeVisible()
  await expect(tavern.getByRole('link', { name: 'Tenant context guide' })).toHaveAttribute('href', /\/guide\/tenant-context/)

  // Sail there, and the market shows the price the rumour told of.
  await page.getByRole('link', { name: 'Back to the quay' }).click()
  await page.getByRole('button', { name: `Sail to ${nameOf(about)}` }).click()
  await expect(page).toHaveURL(`${quay(about)}/`)
  await page.getByTestId('captain-market').click()
  const card = page.getByTestId('market-board').locator(`[data-good="${good}"]`)
  await expect(card.locator(`[data-price="${side}"]`)).toHaveText(price === '' ? '—' : price)

  // This port's tavern tells of yet another port, never of itself.
  await expect(page.getByTestId('rumour')).not.toHaveAttribute('data-rumour-port', about)
})

test('keeps the rumour but warns when its port is already blockaded', async ({ page }) => {
  await signOn(page, quay('saltwick'))
  await page.getByTestId('captain-market').click()
  await expect(page.getByTestId('rumour')).toHaveAttribute('data-rumour-port', 'foamwell')
  await expect(page.getByTestId('tavern')).toContainText('A blockade of Foamwell: no ship may sail there today.')
})
