import { readFileSync } from 'node:fs'
import { expect, hydrated, openShipsLog, test } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`

test('shows the same two starter files and expected results as the README', async ({ page }) => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  await page.goto(`${apex}/how-it-works`)
  await hydrated(page)
  const starter = page.getByRole('region', { name: 'Serve two tenants from one page' })
  await expect(starter.locator('figcaption')).toHaveText(['nuxt.config.ts', 'app/app.vue'])
  const files = await starter.locator('pre code').allTextContents()
  expect(files).toHaveLength(2)
  expect(files[0]).toContain('tenants: [\'saltwick\', \'gullhaven\']')
  expect(files[1]).toContain('{{ tenant?.id ?? \'apex\' }}')
  const snippets = [...readme.matchAll(/```(?:ts|vue)\n([\s\S]*?)\n```/g)]
  expect(files).toEqual(snippets.slice(0, 2).map(match => match[1]))

  for (const [host, result] of [
    ['saltwick.localhost', 'saltwick'], ['gullhaven.localhost', 'gullhaven'],
    ['localhost', 'apex'], ['missing.localhost', '404'],
  ]) {
    const url = `http://${host}:3000/`
    const row = starter.locator('dl > div').filter({ hasText: url })
    await expect(row.locator('dd')).toHaveText(`→ ${result}`)
    expect(readme).toContain(`| \`${url}\` | \`${result}\` |`)
  }
})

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
  await page.getByRole('link', { name: 'compare the live ports' }).click()
  await expect(page).toHaveURL(`${apex}/how-it-works#game`)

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
    await expect(quay.getByTestId('resolution-tenant-id')).toHaveText(id)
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
