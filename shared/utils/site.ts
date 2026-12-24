import type { PortLanguage } from './languages'

/**
 * Site config of the sea, for `nuxt-site-config` and the Nuxt SEO modules that
 * read it: the sitemap, robots.txt and the social images.
 *
 * The apex's values are `site` in `nuxt.config.ts`. A port's are its tenant's
 * `site` field, which Nuxt Tenancy applies on the port's requests, together
 * with its primary origin as `url`. Site config is sent to the
 * browser with every page, so nothing in it is server-only.
 */

/** The site config of the apex, `leaking.fyi`. */
export const SEA_SITE = {
  name: 'leaking.fyi',
  trailingSlash: false,
  description: 'Try Nuxt Tenancy in a working example. Switch hosts, inspect the tenant data and see how one Nuxt app keeps each port’s cache separate.',
} as const

/** The site config of the operator host, which search engines are kept out of. */
export const OPERATOR_SITE = {
  name: 'Harbour authority',
  description: 'View every port on leaking.fyi and see how often the lookup resolver answers from its cache.',
} as const

/** The files the social image is drawn from, relative to the project root. They determine its signed revision. */
export const SOCIAL_IMAGE_FILES = [
  'app/components/OgImage/Sea.takumi.vue',
  'public/art/schooner.webp',
  'public/art/coral.webp',
  'public/art/kelp.webp',
  'public/art/reef.webp',
  'public/art/gull.webp',
  'public/compass.svg',
  'public/fonts/fraunces.woff2',
  'public/fonts/dm-sans.woff2',
] as const

/** Let the deployment decide indexing. Short-lived founded ports can only opt out. */
export function portSite({ name, language, founded }: { name: string, language: PortLanguage, founded?: boolean }) {
  return {
    name,
    defaultLocale: language,
    description: `The port of ${name} on leaking.fyi, a trading game in which every port is a tenant.`,
    ...(founded && { indexable: false as const }),
  }
}

/**
 * The paths with a route scope, for the sitemap: each host's sitemap lists
 * only the pages that host serves. The module answers 404 for a page of the
 * other side, so these are kept next to the scopes in `nuxt.config.ts` and
 * the pages' `definePageMeta`. The site config tests request each
 * listed page so a missing scope shows up as a 404.
 */
export const APEX_ONLY_PATHS = ['/found', '/captains', '/how-it-works', '/leaks'] as const
export const PORT_ONLY_PATHS = ['/tides', '/market', '/dashboard', '/dock', '/turned-away', '/harbour-master'] as const

/**
 * Which of the pages with a scope a host serves: the apex's, a port's, or
 * neither, on the operator host, a reserved subdomain.
 */
export type SitemapSide = 'apex' | 'port' | 'neither'

/** Whether `path` is listed in the sitemap of a host on the given side. */
export function inSitemapOf(side: SitemapSide, path: string): boolean {
  const scoped = (paths: readonly string[]) => paths.some(prefix => path === prefix || path.startsWith(`${prefix}/`))
  if (scoped(PORT_ONLY_PATHS))
    return side === 'port'
  if (scoped(APEX_ONLY_PATHS))
    return side === 'apex'
  return true
}
