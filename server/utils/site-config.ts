import type { Tenancy } from '#tenancy'
import { isOperatorHost } from '../../shared/utils/hosts'
import { OPERATOR_SITE } from '../../shared/utils/site'

/** The site config a host without a port gets on top of the apex's. */
export interface HostSite {
  /** The host the site's canonical URLs name. */
  host: string
  name?: string
  description?: string
  indexable?: false
}

/**
 * The site of a host that is no port. Nuxt Tenancy sets a port's site config
 * from the host it was resolved from; a host without a tenant keeps the
 * apex's, whose `url` `nuxt-site-config` would otherwise take from the
 * request, `X-Forwarded-Host` included, so that a client could name any
 * host in the canonical URL of a page that `/` then caches for everyone.
 *
 * - The apex and its `www` name the root domain, so `www` points at the apex.
 * - The operator host names itself, with a name of its own, and is kept out
 *   of search engines: it is read-only, for the operator.
 * - An unknown host names itself and is kept out of search engines: its
 *   pages are the 404 of uncharted waters.
 *
 * `null` for a port, whose site config is the module's, and for a request
 * without a resolution, such as `/healthz`.
 */
export function hostSiteOf(tenancy: Tenancy | null): HostSite | null {
  if (!tenancy || tenancy.state === 'tenant')
    return null
  if (tenancy.state === 'unknown')
    return tenancy.host ? { host: tenancy.host, indexable: false } : null
  if (isOperatorHost(tenancy))
    return { host: tenancy.host, ...OPERATOR_SITE, indexable: false }
  if (tenancy.reserved)
    return { host: tenancy.host, indexable: false }
  return { host: tenancy.rootDomain }
}

/** Ports a URL leaves out. */
const DEFAULT_PORTS = new Set(['80', '443'])

/**
 * The origin of `host` for site config, as Nuxt Tenancy works out a port's:
 * `https:` in production, the request's own protocol in development and on
 * a local host, and the port of the request's `Host` header unless it is a
 * default one.
 */
export function siteOrigin(options: { host: string, hostHeader: string | undefined, requestProtocol: string, production: boolean }): string {
  const { host, hostHeader, requestProtocol, production } = options
  const local = host === 'localhost' || host.endsWith('.localhost')
  const port = hostHeader?.match(/:(\d+)$/)?.[1]
  return `${production && !local ? 'https:' : requestProtocol}//${host}${port && !DEFAULT_PORTS.has(port) ? `:${port}` : ''}`
}
