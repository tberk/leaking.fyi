import type { Tenancy } from '#tenancy'
import { isOperatorHost, schemeFor } from '../../shared/utils/hosts'
import { OPERATOR_SITE } from '../../shared/utils/site'

/** What the app adds to the site config of a host without a port. */
export interface HostSite {
  /**
   * The host the site's canonical URLs name, where it is not the one Nuxt
   * Tenancy names: the host the request resolved to.
   */
  host?: string
  name?: string
  description?: string
  indexable?: false
}

/**
 * What a host that is no port gets on top of the apex's site config. Nuxt
 * Tenancy names the origin of the host it resolved as the site's `url`, for
 * a port and for the apex, its `www` and a reserved subdomain alike, and
 * never from `X-Forwarded-Host`, which any client can send. The app adds:
 *
 * - `www` names the root domain, so its canonical URLs point at the apex.
 * - The operator host has a name of its own, and is kept out of search
 *   engines: it is read-only, for the operator.
 * - An unknown host, which the module sets no `url` for, names itself, and
 *   is kept out of search engines: its pages are the 404 of uncharted
 *   waters. Left alone, `nuxt-site-config` would take its `url` from the
 *   request, `X-Forwarded-Host` included.
 *
 * `null` where there is nothing to add: the apex itself, a port, and a
 * request without a resolution, such as `/healthz`.
 */
export function hostSiteOf(tenancy: Tenancy | null): HostSite | null {
  if (!tenancy || tenancy.state === 'tenant')
    return null
  if (tenancy.state === 'unknown')
    return tenancy.host ? { host: tenancy.host, indexable: false } : null
  if (isOperatorHost(tenancy))
    return { ...OPERATOR_SITE, indexable: false }
  if (tenancy.state === 'reserved')
    return { indexable: false }
  return tenancy.subdomain ? { host: tenancy.rootDomain } : null
}

/** Ports a URL leaves out. */
const DEFAULT_PORTS = new Set(['80', '443'])

/**
 * Canonical origin for the app's www and unknown-host overrides.
 * Keep non-default ports for local testing.
 */
export function siteOrigin(options: { host: string, hostHeader: string | undefined, requestProtocol: string, production: boolean }): string {
  const { host, hostHeader, requestProtocol, production } = options
  const port = hostHeader?.match(/:(\d+)$/)?.[1]
  return `${schemeFor(host, requestProtocol, production)}//${host}${port && !DEFAULT_PORTS.has(port) ? `:${port}` : ''}`
}
