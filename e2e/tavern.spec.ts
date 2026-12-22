import { expect, test, signOn } from './fixtures'
import { seededPorts } from '../server/data/sea'
import type { RumourSubject } from '../server/utils/economy'
import { rumourSubject } from '../server/utils/economy'
import { deriveSeaKey } from '../server/utils/sea-secret'
import { port, seaEvent, seaSecret, seaSeedDay } from '../playwright.config'

const quay = (id: string) => `http://${id}.localhost:${port}`
const ports = seededPorts.map(entry => entry.id)
const nameOf = (id: string) => seededPorts.find(entry => entry.id === id)!.public.name

// Pick a reachable destination whose price the market test leaves alone.
function startingPort(): { start: string, subject: RumourSubject } {
  expect(seaEvent).toBe('blockade:foamwell')
  const seed = deriveSeaKey(seaSecret, 'day-seed')
  for (const start of ports) {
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
  await expect(page.getByTestId('tavern')).toContainText('Foamwell is blockaded until midnight UTC.')
})
