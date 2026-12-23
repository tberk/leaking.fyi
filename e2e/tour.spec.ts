import { readFileSync } from 'node:fs'
import { expect, hydrated, openShipsLog, test } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`

test('links from the README to the standalone two-file starter', async ({ page }) => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  expect(readme).toContain('https://leaking.fyi/how-it-works#starter')
  await page.goto(`${apex}/how-it-works#starter`)
  await hydrated(page)
  const starter = page.getByRole('region', { name: 'Serve two tenants from one page' })
  await expect(starter.locator('figcaption')).toHaveText(['nuxt.config.ts', 'app/app.vue'])
  const files = await starter.locator('pre code').allTextContents()
  expect(files).toHaveLength(2)
  expect(files[0]).toContain('tenants: [\'saltwick\', \'gullhaven\']')
  expect(files[1]).toContain('{{ tenant?.id ?? \'apex\' }}')
  for (const [host, result] of [
    ['saltwick.localhost', 'saltwick'], ['gullhaven.localhost', 'gullhaven'],
    ['localhost', 'apex'], ['missing.localhost', '404'],
  ]) {
    const url = `http://${host}:3000/`
    const row = starter.locator('dl > div').filter({ hasText: url })
    await expect(row.locator('dd')).toHaveText(`→ ${result}`)
  }
})

test('compares public pages from the chart and keeps the tour open for optional stops', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`${apex}/`)
  await hydrated(page)
  await page.getByRole('link', { name: 'Take the tour' }).click()
  await expect(page).toHaveURL(`${apex}/how-it-works`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('How it works')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await expect(page.getByRole('link', { name: 'Alias tides' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('1. Compare two tenants')

  async function visit(name: string, host: string, path = '/') {
    const popup = page.waitForEvent('popup')
    await page.getByRole('link', { name, exact: true }).click()
    const example = await popup
    await expect(example).toHaveURL(`http://${host}.localhost:${port}${path}`)
    return example
  }

  const renders = []
  for (const [name, id] of [['Saltwick', 'saltwick'], ['Gullhaven', 'gullhaven']] as const) {
    const quay = await visit(name, id)
    await expect(quay.locator('html')).toHaveAttribute('lang', 'en')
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

  await page.getByText('More examples', { exact: true }).click()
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

test('previews the same public tenant data as each host without changing the guide’s tenant', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(apex)
  await hydrated(page)
  await page.getByRole('link', { name: 'Try the example' }).click()
  const guide = page.getByRole('region', { name: 'Change the hostname' })
  for (const [label, id, goods] of [
    ['Saltwick', 'saltwick', ['salt', 'fish']],
    ['Gullhaven', 'gullhaven', ['timber', 'wool']],
    ['Root domain', null, []],
  ] as const) {
    const button = guide.getByRole('button', { name: label })
    await button.press('Enter')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    const host = id ? `${id}.localhost:${port}` : `localhost:${port}`
    const link = guide.getByRole('link', { name: `${host}/` })
    await expect(link).toHaveAttribute('href', `http://${host}/`)
    const preview = guide.locator('dd')
    await expect(preview.first()).toHaveText(id ? `'${id}'` : 'null')
    for (const good of goods)
      await expect(preview.last()).toContainText(`'${good}'`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

    const popup = page.waitForEvent('popup')
    await link.click()
    const site = await popup
    await openShipsLog(site)
    await expect(site.getByTestId('resolution-tenant-id')).toHaveText(id ?? 'None')
    if (id) {
      await site.getByText('Public tenant data', { exact: true }).click()
      for (const good of goods)
        await expect(site.getByRole('dialog').locator('pre')).toContainText(`"${good}"`)
    }
    await site.close()
  }
  await expect(page).toHaveURL(`${apex}/#compare`)
  expect((await context.cookies()).some(cookie => cookie.name === 'captain')).toBe(false)
})

test('links the guide to starter code and explains the expected tenant-only 404', async ({ page }) => {
  await page.goto(apex)
  await hydrated(page)
  await page.getByRole('link', { name: 'Starter code' }).click()
  await expect(page.getByRole('heading', { name: 'Serve two tenants from one page' })).toBeInViewport()
  const example = page.getByRole('link', { name: 'Root domain (404)' })
  await expect(page.getByText('404 Not Found', { exact: true })).toBeVisible()
  const popup = page.waitForEvent('popup')
  await example.click()
  const denied = await popup
  await expect(denied).toHaveURL(`${apex}/tides`)
  await expect(denied.locator('body')).toHaveText('Not Found')
  await denied.close()
  await expect(page.getByRole('heading', { name: '2. Limit a route to tenants' })).toBeInViewport()
})

test('compares a leaking cache with Nuxt Tenancy and shows the code behind it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(apex)
  await hydrated(page)
  const leak = page.getByRole('region', { name: 'See a tenant leak' })
  const row = (name: string) => leak.getByRole('row', { name: new RegExp(name) }).getByRole('cell')
  await expect(row('Saltwick')).toHaveText(['saltwick', 'saltwick'])
  await expect(row('Gullhaven')).toHaveText(['saltwick Leaked', 'gullhaven'])
  await expect(row('Root domain')).toHaveText(['saltwick Leaked', 'apex'])

  await leak.getByRole('link', { name: 'Compare the code' }).click()
  await expect(page).toHaveURL(`${apex}/leaks#cache-leak`)
  await expect(leak.getByRole('heading', { name: 'See a tenant leak' })).toBeInViewport()
  await page.getByText('Compare the code', { exact: true }).click()
  await expect(page.getByRole('region', { name: 'Plain Nuxt' }).locator('figcaption')).toHaveText(['nuxt.config.ts', 'server/middleware/tenant.ts', 'app/app.vue'])
  const tenancy = page.getByRole('region', { name: 'Nuxt Tenancy', exact: true })
  await expect(tenancy.locator('figcaption')).toHaveText(['nuxt.config.ts', 'app/app.vue'])
  await expect(tenancy.locator('code').first()).toContainText('modules: [\'nuxt-tenancy\']')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
