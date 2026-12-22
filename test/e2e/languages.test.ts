import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import type { PortLanguage } from '../../shared/utils/languages'
import { inHtml, translator } from '../i18n'
import { fetchWithHost } from '../utils'
import { APEX, foundPort } from './harbour'
import { hostOf, html, setCookies, signOn, voyage } from './sea'
import { setupApp } from './setup'

/** The language `<html>` names in a page. */
function langOf(body: string): string | undefined {
  return /<html[^>]*\slang="([^"]*)"/.exec(body)?.[1]
}

/** Whether `body` says the message `key` as a page in `language` says it. */
function says(body: string, language: PortLanguage, key: string, values: Record<string, unknown> = {}): boolean {
  return body.includes(inHtml(translator(language)(key, values)))
}

describe('a language per port', async () => {
  await setupApp()

  it.each(seededPorts.map(port => [port.id, port.public.language] as const))('renders the quay of %s in %s on the server', async (port, language) => {
    const res = await fetchWithHost('/', hostOf(port), html)
    expect(res.status).toBe(200)
    expect(langOf(res.body)).toBe(language)
    expect(says(res.body, language, 'quay.kicker')).toBe(true)
    expect(says(res.body, language, 'quay.market.text')).toBe(true)
    expect(says(res.body, language, 'common.backToChart')).toBe(true)
    // The goods it produces, named in its language.
    for (const good of seededPorts.find(other => other.id === port)!.public.produces)
      expect(says(res.body, language, `goods.${good}`), good).toBe(true)
  })

  it('keeps public Site Config and localized metadata aligned during concurrent renders', async () => {
    const ports = seededPorts.map(({ id, public: { name, language } }) => ({ host: hostOf(id), name, language }))
    for (const language of ['de', 'fr', 'es', 'nl'] as const) {
      const { slug, host } = await foundPort({ language })
      ports.push({ host, name: slug.charAt(0).toUpperCase() + slug.slice(1), language })
    }
    await Promise.all(ports.map(async ({ host, name, language }) => {
      const [bootstrap, page] = await Promise.all([
        fetchWithHost('/__tenancy', host),
        fetchWithHost('/tides', host, { ...html, 'accept-language': 'fr', 'cookie': 'i18n_redirected=es' }),
      ])
      expect(JSON.parse(bootstrap.body).site).toMatchObject({ name, defaultLocale: language, url: `https://${host}` })
      expect(langOf(page.body)).toBe(language)
      const t = translator(language)
      expect(page.body).toContain(`property="og:title" content="${t('tides.title')} · ${name}"`)
      expect(page.body).toContain(`property="og:description" content="${t('tides.note')}"`)
      expect(page.body).not.toContain('hreflang=')
    }))
  })

  it('speaks English on the apex, the operator host and uncharted waters', async () => {
    for (const [host, status] of [[APEX, 200], [`www.${APEX}`, 200], [`harbourmaster.${APEX}`, 200], [`nowhere.${APEX}`, 404]] as const) {
      const res = await fetchWithHost('/', host, html)
      expect(res.status, host).toBe(status)
      expect(langOf(res.body), host).toBe('en')
    }
    const uncharted = await fetchWithHost('/', `nowhere.${APEX}`, html)
    expect(uncharted.body).toContain('Uncharted waters')
  })

  it('uses the port language regardless of browser settings or cookies', async () => {
    const { host } = await foundPort({ language: 'de' })
    for (const headers of [{ 'accept-language': 'fr-FR,fr;q=0.9' }, { cookie: 'i18n_redirected=nl' }, { 'accept-language': 'en' }]) {
      const res = await fetchWithHost('/', host, { ...html, ...headers })
      expect(langOf(res.body)).toBe('de')
      expect(res.headers['cache-control']).toContain('no-store')
      expect(setCookies(res)).toEqual([])
    }
    const tidemoor = await fetchWithHost('/', hostOf('tidemoor'), { ...html, 'accept-language': 'de' })
    expect(langOf(tidemoor.body)).toBe('en')
    expect(tidemoor.body).toContain(`data-rendered-host="${hostOf('tidemoor')}"`)
  })

  it('keeps the market in English when sailing between built-in ports', async () => {
    const cookie = await signOn(hostOf('kelpford'))
    const atTidemoor = await voyage(cookie, 'kelpford', 'tidemoor')
    const market = await fetchWithHost('/market', hostOf('tidemoor'), { ...html, cookie: atTidemoor })
    expect(market.status).toBe(200)
    expect(langOf(market.body)).toBe('en')
    for (const key of ['market.kicker', 'tavern.title', 'market.howPricesMove', 'common.voyagesLeft', 'goods.iron'])
      expect(says(market.body, 'en', key), key).toBe(true)
    expect(says(market.body, 'en', 'market.title', { port: 'Tidemoor' })).toBe(true)
    const closed = await fetchWithHost('/market', hostOf('kelpford'), { ...html, cookie })
    expect(says(closed.body, 'en', 'market.closed.elsewhere', { port: 'Tidemoor' })).toBe(true)
  })

  it('renders a founded port\'s pages in the language picked at the harbour office', async () => {
    const { host, cookie } = await foundPort({ language: 'de' })
    const quay = await fetchWithHost('/', host, html)
    expect(langOf(quay.body)).toBe('de')
    expect(says(quay.body, 'de', 'quay.founded')).toBe(true)

    const dashboard = await fetchWithHost('/dashboard', host, { ...html, cookie })
    expect(dashboard.status).toBe(200)
    expect(langOf(dashboard.body)).toBe('de')
    for (const key of ['dashboard.kicker', 'dashboard.fees.title', 'dashboard.settings.save', 'dashboard.close.title', 'common.noTrade'])
      expect(says(dashboard.body, 'de', key), key).toBe(true)

    // Refused, it says so in its language too.
    const refused = await fetchWithHost('/dashboard', host, html)
    expect(refused.status).toBe(403)
    expect(says(refused.body, 'de', 'dashboard.refused.founded')).toBe(true)

    const dutch = await foundPort({ language: 'nl' })
    expect(langOf((await fetchWithHost('/', dutch.host, html)).body)).toBe('nl')
  })

  it('turns a ticket away, and answers a missing page, in the port\'s language', async () => {
    const spanish = await foundPort({ language: 'es' })
    const turned = await fetchWithHost('/turned-away?reason=used', spanish.host, html)
    expect(turned.status).toBe(409)
    expect(langOf(turned.body)).toBe('es')
    expect(says(turned.body, 'es', 'turnedAway.docking.used')).toBe(true)

    const dutch = await foundPort({ language: 'nl' })
    const missing = await fetchWithHost('/no-such-page', dutch.host, html)
    expect(missing.status).toBe(404)
    expect(langOf(missing.body)).toBe('nl')
    expect(says(missing.body, 'nl', 'error.notFound.title')).toBe(true)
  })

  it('keeps the ship\'s log in English on every port', async () => {
    const res = await fetchWithHost('/', hostOf('kelpford'), html)
    expect(res.body).toContain('Ship&#39;s log')
  })
})
