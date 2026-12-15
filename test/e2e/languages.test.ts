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

/** The host and time a page was rendered for, which a cached page keeps. */
function renderMark(body: string): string | undefined {
  return /data-rendered-at="([^"]+)"/.exec(body)?.[1]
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

  it('speaks English on the apex, the operator host and uncharted waters', async () => {
    for (const [host, status] of [[APEX, 200], [`www.${APEX}`, 200], [`harbourmaster.${APEX}`, 200], [`nowhere.${APEX}`, 404]] as const) {
      const res = await fetchWithHost('/', host, html)
      expect(res.status, host).toBe(status)
      expect(langOf(res.body), host).toBe('en')
    }
    const uncharted = await fetchWithHost('/', `nowhere.${APEX}`, html)
    expect(uncharted.body).toContain('Uncharted waters')
  })

  it('takes the language from the port alone, not the browser or a cookie, and keeps one cached quay per host', async () => {
    const first = await fetchWithHost('/', hostOf('kelpford'), html)
    for (const headers of [{ 'accept-language': 'fr-FR,fr;q=0.9' }, { cookie: 'i18n_redirected=nl' }, { 'accept-language': 'en' }]) {
      const res = await fetchWithHost('/', hostOf('kelpford'), { ...html, ...headers })
      expect(langOf(res.body)).toBe('de')
      // The same entry of the cache, rendered once for this host.
      expect(renderMark(res.body)).toBe(renderMark(first.body))
      expect(setCookies(res)).toEqual([])
    }
    // Another host's quay is its own entry, in its own language.
    const tidemoor = await fetchWithHost('/', hostOf('tidemoor'), { ...html, 'accept-language': 'de' })
    expect(langOf(tidemoor.body)).toBe('fr')
    expect(tidemoor.body).toContain(`data-rendered-host="${hostOf('tidemoor')}"`)
  })

  it('renders a German port\'s market in German, and the French port\'s once the ship sails there', async () => {
    const cookie = await signOn(hostOf('kelpford'))
    const market = await fetchWithHost('/market', hostOf('kelpford'), { ...html, cookie })
    expect(market.status).toBe(200)
    expect(langOf(market.body)).toBe('de')
    for (const key of ['market.kicker', 'tavern.title', 'market.howPricesMove', 'common.voyagesLeft', 'goods.iron'])
      expect(says(market.body, 'de', key), key).toBe(true)
    expect(says(market.body, 'de', 'market.title', { port: 'Kelpford' })).toBe(true)
    expect(market.body).not.toContain('The market answers only')
    expect(says(market.body, 'en', 'market.howPricesMove')).toBe(false)

    const atTidemoor = await voyage(cookie, 'kelpford', 'tidemoor')
    const french = await fetchWithHost('/market', hostOf('tidemoor'), { ...html, cookie: atTidemoor })
    expect(french.status).toBe(200)
    expect(langOf(french.body)).toBe('fr')
    expect(says(french.body, 'fr', 'market.howPricesMove')).toBe(true)
    expect(says(french.body, 'de', 'market.howPricesMove')).toBe(false)

    // Kelpford's market, now closed to the ship, says why in German.
    const closed = await fetchWithHost('/market', hostOf('kelpford'), { ...html, cookie })
    expect(says(closed.body, 'de', 'market.closed.elsewhere', { port: 'Tidemoor' })).toBe(true)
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
    const turned = await fetchWithHost('/turned-away?reason=used', hostOf('foamwell'), html)
    expect(turned.status).toBe(409)
    expect(langOf(turned.body)).toBe('es')
    expect(says(turned.body, 'es', 'turnedAway.docking.used')).toBe(true)

    const missing = await fetchWithHost('/no-such-page', hostOf('gullhaven'), html)
    expect(missing.status).toBe(404)
    expect(langOf(missing.body)).toBe('nl')
    expect(says(missing.body, 'nl', 'error.notFound.title')).toBe(true)
  })

  it('keeps the ship\'s log in English on every port', async () => {
    const res = await fetchWithHost('/', hostOf('kelpford'), html)
    expect(res.body).toContain('Ship&#39;s log')
  })
})
