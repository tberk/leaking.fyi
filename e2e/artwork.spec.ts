import type { Locator } from '@playwright/test'
import { port } from '../playwright.config'
import { expect, hydrated, test } from './fixtures'

const apex = `http://localhost:${port}`
const ports = ['saltwick', 'gullhaven', 'tidemoor', 'brinmouth', 'kelpford', 'foamwell', 'farisle', 'calmcove']

// The old compass had blue computed styles but rendered a yellow-green
// streak across its horizontal points at some scales. Check the paint.
async function expectBlueCompass(compass: Locator) {
  const png = await compass.screenshot()
  const colours = await compass.page().evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    // Only sample the two horizontal points. A new port's flag can reach
    // the corners of the bounding box outside the compass.
    const { data } = context.getImageData(0, image.height * 0.4, image.width, image.height * 0.35)
    let blue = 0
    let yellowGreen = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 2]! - data[i]! > 80)
        blue++
      if (data[i + 1]! - data[i + 2]! > 20)
        yellowGreen++
    }
    return { blue, yellowGreen }
  }, png.toString('base64'))
  expect(colours.blue).toBeGreaterThan(0)
  expect(colours.yellowGreen).toBe(0)
}

for (const [colorScheme, width] of [['light', 360], ['dark', 1280]] as const) {
  test(`chart and harbour office fit at ${width}px in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['/', '/found']) {
      await page.goto(apex + path)
      await hydrated(page)
      const chart = page.getByRole('group', { name: /^The sea chart/ })
      await expectBlueCompass(chart.getByTestId('sea-map-compass'))
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      if (path === '/') {
        await chart.getByRole('link', { name: /^Saltwick/ }).click({ trial: true })
        continue
      }
      const notes = page.getByRole('complementary', { name: 'After founding' })
      await expect(notes).toContainText('cookie')
      await expect(notes.getByTestId('found-abandonment')).toContainText('24 hours')
      // Pick a free anchorage immediately south of Kelpford.
      const spot = chart.getByTestId('sea-map-anchorages').locator('circle[cy="180"]:is([cx="380"], [cx="420"], [cx="460"], [cx="500"])').first()
      const box = (await spot.boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      const marker = chart.getByTestId('sea-map-planned')
      await expect(marker).toHaveAttribute('data-chart-x', (await spot.getAttribute('cx'))!)
      await expect(marker).toHaveAttribute('data-chart-y', (await spot.getAttribute('cy'))!)
      const goods = (await chart.locator('[data-chart-port="kelpford"] text').last().boundingBox())!
      const name = (await marker.locator('text').boundingBox())!
      expect(name.y).toBeGreaterThan(goods.y + goods.height)
    }
  })
}

for (const [width, targets] of [[320, ports], [1280, ['saltwick', 'kelpford']]] as const) {
  test(`quay scenes leave the controls clear at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 800 })
    for (const id of targets) {
      await page.goto(`http://${id}.localhost:${port}/`)
      await hydrated(page)
      await expect(page.getByTestId('captain-offer')).toBeVisible()
      const offer = page.getByTestId('captain-ashore')
      await expect(offer.getByRole('button').last()).toBeInViewport({ ratio: 1 })
      for (const label of await offer.locator('button [data-slot="label"]').all())
        expect(await label.evaluate(el => el.scrollWidth <= el.clientWidth), id).toBe(true)
      const scene = page.getByTestId('quay-scene')
      await expect(scene).toBeInViewport({ ratio: 1 })
      await expect(scene).toHaveAttribute('aria-hidden', 'true')
      expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBe(width)
      const art = (await scene.boundingBox())!
      for (const control of [page.locator('a[href="/tides"]'), page.getByTestId('captain-ashore')]) {
        const box = (await control.boundingBox())!
        expect(box.x + box.width <= art.x || box.y + box.height <= art.y || box.y >= art.y + art.height, id).toBe(true)
      }
    }
  })
}

test('offers the same ports in both views and keeps the list usable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(apex)
  await hydrated(page)
  const map = page.getByRole('group', { name: 'The sea chart' })
  const destinations = await map.locator('[data-port-link]').evaluateAll(links =>
    links.map(link => link.getAttribute('href')))
  await page.getByRole('button', { name: 'Enlarge map' }).click()
  expect((await map.boundingBox())!.width).toBeGreaterThan(640)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await map.getByRole('link', { name: /^Farisle/ }).click({ trial: true })
  await page.getByRole('button', { name: 'Fit map to screen' }).click()
  await expect(map).toBeInViewport({ ratio: 1 })

  const list = page.getByRole('button', { name: 'List', exact: true })
  await list.click()
  await expect(list).toHaveAttribute('aria-pressed', 'true')
  await expect(map).toBeHidden()
  for (const id of ports) {
    const href = `http://${id}.localhost:${port}/`
    expect(destinations).toContain(href)
    const card = page.locator(`li a[href="${href}"]`)
    await expect(card).toBeVisible()
    await card.scrollIntoViewIfNeeded()
    await expect.poll(() => card.locator('img').evaluateAll(images =>
      images.filter(image => image.naturalWidth > 0).length)).toBe(3)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(map).toBeVisible()
})

test('pauses and resumes ambient motion and follows reduced motion preferences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(apex)
  await hydrated(page)
  const animations = () => page.locator('main').evaluate(main =>
    main.getAnimations({ subtree: true })
      .filter(animation => animation.effect?.getTiming().iterations === Infinity)
      .map(animation => animation.playState))
  expect((await animations()).length).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Pause animations' }).click()
  await expect.poll(animations).toEqual(expect.arrayContaining(['paused']))
  expect(await animations()).not.toContain('running')
  await page.getByRole('button', { name: 'Resume animations' }).click()
  await expect.poll(animations).toContain('running')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.getByRole('button', { name: 'Pause animations' })).toBeHidden()
  await expect.poll(animations).toEqual([])
})
