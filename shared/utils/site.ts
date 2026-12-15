/**
 * Site config of the sea, for `nuxt-site-config` and the Nuxt SEO modules that
 * read it: the sitemap, robots.txt and the social images.
 *
 * The apex's values are `site` in `nuxt.config.ts`. A port's are its tenant's
 * `site` field, which Nuxt Tenancy applies on the port's requests, together
 * with the origin it was requested on as `url`. Site config is sent to the
 * browser with every page, so nothing in it is server-only.
 */

/** The site config of the apex, `leaking.fyi`. */
export const SEA_SITE = {
  name: 'leaking.fyi',
  description: 'A trading game in which every port is a tenant. Every ship leaks, and no port does.',
} as const

/** The site config of the operator host, which search engines are kept out of. */
export const OPERATOR_SITE = {
  name: 'Harbourmaster',
  description: 'The operator\'s view of leaking.fyi: every port, and how the lookup resolver\'s cache is doing.',
} as const

/**
 * The site config of a port, seeded or founded. Its URL is the origin it was
 * requested on, unless the port has a domain of its own: then that domain's,
 * so its canonical URLs, sitemap and social image name it on every host.
 */
export type PortSite = {
  name: string
  description: string
  url?: string
  /** Founded ports are kept out of search engines. */
  indexable?: false
}

/**
 * The site config of a port. Founded ports are made by visitors and may be
 * gone within a day, so they say `indexable: false`, which keeps them out of
 * search engines in their `robots.txt`, their headers and their pages.
 */
export function portSite(name: string, options: { founded?: boolean } = {}): PortSite {
  return {
    name,
    description: `The port of ${name} on leaking.fyi, a trading game in which every port is a tenant.`,
    ...(options.founded && { indexable: false as const }),
  }
}

/**
 * The paths with a route scope, for the sitemap: each host's sitemap lists
 * only the pages that host serves. The module answers 404 for a page of the
 * other side, so these are kept next to the scopes in `nuxt.config.ts` and
 * the pages' `definePageMeta`. The leak report's sitemap check requests every
 * page a sitemap lists, so a scope missing here shows up as a failed check.
 */
export const APEX_ONLY_PATHS = ['/found', '/captains', '/leaks'] as const
export const PORT_ONLY_PATHS = ['/market', '/dashboard', '/dock', '/turned-away', '/harbour-master'] as const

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

/**
 * A URL with the path prefix of a port in the bay once where a module wrote
 * it twice, as `nuxt-og-image` does: `https://leaking.fyi/calmcove/calmcove/_og/x.png`
 * is `https://leaking.fyi/calmcove/_og/x.png`. Any other URL is left as it is.
 */
export function withSinglePrefix(url: string, prefix: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  }
  catch {
    return url
  }
  const twice = `${prefix}${prefix}`
  if (parsed.pathname !== twice && !parsed.pathname.startsWith(`${twice}/`))
    return url
  parsed.pathname = parsed.pathname.slice(prefix.length)
  return parsed.href
}

/**
 * The canonical form of a page's URL: without a trailing slash below the
 * root of its origin, as the sitemaps list pages, so the quay of a port in
 * the bay is `https://leaking.fyi/calmcove`, while a host's own quay stays
 * `https://saltwick.leaking.fyi/`.
 */
export function canonicalUrl(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  }
  catch {
    return url
  }
  if (parsed.pathname === '/' || !parsed.pathname.endsWith('/'))
    return url
  parsed.pathname = parsed.pathname.replace(/\/+$/, '')
  return parsed.href
}
