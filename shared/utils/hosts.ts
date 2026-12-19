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

/* Keep the scheme and non-default port of this request when returning to the chart. */
export function originFor(requestUrl: URL, host: string): string {
  return `${requestUrl.protocol}//${host}${requestUrl.port ? `:${requestUrl.port}` : ''}`
}
