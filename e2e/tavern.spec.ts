import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { seededPorts } from '../server/data/sea'
import { rumourSubject } from '../server/utils/economy'
import { deriveSeaKey } from '../server/utils/sea-secret'
import { port, seaEvent, seaSecret } from '../playwright.config'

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
 * A port whose tavern tells today of a port a ship can sail to and whose
 * price no other test moves: not the blockaded Foamwell, and not the wool
 * that the market test trades in Kelpford and Brinmouth.
 */
function startingPort(): string {
  expect(seaEvent).toBe('blockade:foamwell')
  const seed = deriveSeaKey(seaSecret, 'day-seed')
  const day = new Date().toISOString().slice(0, 10)
  const start = ports.find((id) => {
    const subject = rumourSubject(seed, day, id, ports)!
    return subject.port !== 'foamwell' && !(subject.good === 'wool' && ['kelpford', 'brinmouth'].includes(subject.port))
  })
  expect(start, `no tavern on ${day} tells of a port this test can sail to`).toBeDefined()
  return start!
}

test('hears a rumour in one port\'s tavern, and finds the price it told of in the other', async ({ page }) => {
  const start = startingPort()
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
  await expect(rumour).toContainText(`At ${nameOf(about)}, `)
  await expect(tavern.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', /\/guide\/tenant-context/)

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
