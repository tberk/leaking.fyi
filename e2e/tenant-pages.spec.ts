import type { Page } from '@playwright/test'
import type { Router } from 'vue-router'
import { port } from '../playwright.config'
import { expect, hydrated, test, translator } from './fixtures'

// The quay's links reload the document. Exercise Nuxt's client-side scope checks too.
async function navigate(page: Page, path: string) {
  await hydrated(page)
  await page.evaluate(async (path) => {
    type Root = HTMLElement & { __vue_app__: { $nuxt: { $router: Router } } }
    const root = document.querySelector<Root>('#__nuxt')!
    await root.__vue_app__.$nuxt.$router.push(path)
  }, path)
}

for (const [name, language] of [['Saltwick', 'en'], ['Gullhaven', 'nl']] as const) {
  test(`client navigation at ${name} admits the port and leaves access checks to the APIs`, async ({ page }) => {
    const t = translator(language)
    await page.goto(`http://${name.toLowerCase()}.localhost:${port}/`)
    await navigate(page, '/market')
    await expect(page).toHaveTitle(`${t('market.title', { port: name })} · leaking.fyi`)
    await expect(page.getByTestId('market-closed')).toHaveAttribute('data-reason', 'no-captain')
    await navigate(page, '/dashboard')
    await expect(page).toHaveTitle(`${t('dashboard.title', { port: name })} · leaking.fyi`)
    await expect(page.getByTestId('dashboard-refused')).toBeVisible()
  })
}

for (const path of ['/market', '/dashboard']) {
  test(`client navigation denies ${path} before an API read outside a port`, async ({ page }) => {
    const reads: string[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === `/api${path}`)
        reads.push(request.url())
    })
    for (const host of ['localhost', 'harbourmaster.localhost']) {
      await page.goto(`http://${host}:${port}/`)
      await expect(navigate(page, path)).rejects.toThrow(`Page not found: ${path}`)
      await expect(page.getByTestId('error-title')).toHaveText('Nothing moored here')
      expect(reads).toEqual([])
    }
  })
}
