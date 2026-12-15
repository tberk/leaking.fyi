/** How a host resolved, as far as links between the hosts of the sea need it. */
export type SeaTenancy
  = | { state: 'apex' | 'tenant', rootDomain?: string }
    | { state: 'unknown', host: string | null }

/**
 * The root domain a host sits under, for links between the apex and the ports.
 *
 * The apex and a port take it from their resolution, which names the root
 * domain the host is or is below; a port on a custom domain would have none.
 * An unknown host's resolution names no root domain, so for an uncharted
 * subdomain, one label under it, it is the host without its first label. A
 * host that is a bare domain, such as `example.com`, has none.
 */
export function rootDomainOf(tenancy: SeaTenancy | null): string | null {
  if (!tenancy)
    return null
  if (tenancy.state !== 'unknown')
    return tenancy.rootDomain ?? null
  const rest = tenancy.host?.slice(tenancy.host.indexOf('.') + 1)
  if (!tenancy.host?.includes('.') || !rest || (!rest.includes('.') && rest !== 'localhost'))
    return null
  return rest
}

/**
 * The origin of `host`, with the scheme and port of the current request, so
 * that links work at `https://leaking.fyi` and at `http://localhost:3000` alike.
 */
export function originFor(requestUrl: URL, host: string): string {
  return `${requestUrl.protocol}//${host}${requestUrl.port ? `:${requestUrl.port}` : ''}`
}

/**
 * The label of the operator host, `harbourmaster.leaking.fyi`: a reserved
 * subdomain, so it is never a port, and the module never asks a resolver
 * about it. No founded port can take it, as names come from word lists.
 */
export const OPERATOR_SUBDOMAIN = 'harbourmaster'

/** Whether a resolution is the operator host's: the apex state, on the reserved subdomain. */
export function isOperatorHost(tenancy: { state: string, subdomain?: string, reserved?: true } | null | undefined): boolean {
  return tenancy?.state === 'apex' && tenancy.reserved === true && tenancy.subdomain === OPERATOR_SUBDOMAIN
}
