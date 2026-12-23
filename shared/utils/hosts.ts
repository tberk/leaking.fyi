export const SEA_ROOT_DOMAIN = 'leaking.fyi'
/** Isle's own domain. It keeps the port's earlier name, as a custom domain need not match the tenant ID. */
export const ISLE_DOMAIN = 'farisle.tberk.com'
export const OPERATOR_SUBDOMAIN = 'harbourmaster'

/** Only Isle serves a port outside the deployment root. */
export function rootDomainOf(tenancy: { state: string, rootDomain?: string, host?: string | null } | null): string | null {
  return tenancy?.rootDomain ?? (tenancy?.state === 'tenant' && tenancy.host === ISLE_DOMAIN ? SEA_ROOT_DOMAIN : null)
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
