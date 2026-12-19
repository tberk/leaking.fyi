export const SEA_ROOT_DOMAIN = 'leaking.fyi'
export const FARISLE_DOMAIN = 'farisle.tberk.com'
export const OPERATOR_SUBDOMAIN = 'harbourmaster'

/** Only Farisle serves a port outside the deployment root. */
export function rootDomainOf(tenancy: { state: string, rootDomain?: string, host?: string | null } | null): string | null {
  return tenancy?.rootDomain ?? (tenancy?.state === 'tenant' && tenancy.host === FARISLE_DOMAIN ? SEA_ROOT_DOMAIN : null)
}

export function isOperatorHost(tenancy: { state: string, subdomain?: string } | null | undefined): boolean {
  return tenancy?.state === 'reserved' && tenancy.subdomain === OPERATOR_SUBDOMAIN
}

/** Whether a host is a loopback name, `localhost` or a host below it, served over plain HTTP in development and tests. */
export function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost')
}

/**
 * The scheme of links to `host`: `https:` in production, which is all the sea
 * is served on, and the request's own in development and on a local host.
 *
 * The sea-wide leak check requests the HTTPS cache entry in production.
 * Even a request without a forwarded scheme should render HTTPS links
 * between production hosts.
 */
export function schemeFor(host: string, requestProtocol: string, production: boolean = !import.meta.dev): string {
  return production && !isLoopbackHost(host) ? 'https:' : requestProtocol
}

/**
 * The origin of `host`, with the scheme `schemeFor` gives it and the port of
 * the current request, so that links work at `https://leaking.fyi` and at
 * `http://localhost:3000` alike, whichever request rendered the page.
 */
export function originFor(requestUrl: URL, host: string, production: boolean = !import.meta.dev): string {
  return `${schemeFor(host, requestUrl.protocol, production)}//${host}${requestUrl.port ? `:${requestUrl.port}` : ''}`
}
