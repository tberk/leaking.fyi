import { expect, hydrated, openShipsLog, test } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`

test('compares public pages from the chart and keeps the tour open for optional stops', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`${apex}/`)
  await hydrated(page)
  const intro = page.getByRole('region', { name: 'How it works' })
  await intro.getByRole('link', { name: 'Take the one-minute tour' }).click()
  await expect(page).toHaveURL(`${apex}/how-it-works`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How it works')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await expect(page.getByRole('link', { name: 'Alias tides' })).toHaveCount(0)

  async function visit(name: string, host: string, path = '/') {
    const popup = page.waitForEvent('popup')
    await page.getByRole('link', { name, exact: true }).click()
    const example = await popup
    await expect(example).toHaveURL(`http://${host}.localhost:${port}${path}`)
    return example
  }

  const renders = []
  for (const [name, id, language] of [['Saltwick', 'saltwick', 'en'], ['Gullhaven', 'gullhaven', 'nl']] as const) {
    const quay = await visit(name, id)
    await expect(quay.locator('html')).toHaveAttribute('lang', language)
    await openShipsLog(quay)
    await expect(quay.getByTestId('resolution-port')).toHaveText(`${name} (${id})`)
    await quay.close()

    const report = await visit(`${name} tides`, id, '/tides')
    await openShipsLog(report)
    const render = report.getByTestId('tide-render')
    await expect(render).toHaveText(/\S+/)
    renders.push(await render.textContent())
    await report.close()
  }
  expect(renders[0]).not.toBe(renders[1])
  expect((await context.cookies()).some(cookie => cookie.name === 'captain')).toBe(false)

  const operator = await visit('Harbour authority', 'harbourmaster')
  await expect(operator.getByTestId('operator-cache')).toBeVisible()
  await operator.close()
  const island = await visit('Farisle tides', 'farisle', '/tides')
  await expect(island.locator('[data-tide-port]')).toHaveAttribute('data-tide-port', 'farisle')
  await island.close()
  const bay = await visit('Start at Calmcove', 'calmcove')
  await expect(bay.getByRole('button', { name: /^Sign on as / })).toBeVisible()
  await bay.close()
})
