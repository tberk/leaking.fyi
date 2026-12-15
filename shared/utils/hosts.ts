/** The domain the sea is served from: the apex, and every port below it. */
export const SEA_ROOT_DOMAIN = 'leaking.fyi'

/**
 * Ports on a domain of their own, outside the sea's root domain, by id: the
 * far island. The module's `customDomains` are made from it, and so is the
 * port's site URL. Under the sea's root domain the port is reached on its
 * domain, and its subdomain there redirects pages to it. Under any other root
 * domain, such as `localhost` in development and tests, which the domain does
 * not lead to, it is reached at `<id>.<rootDomain>` like every other port.
 */
export const PORT_DOMAINS: Readonly<Record<string, string>> = {
  farisle: 'farisle.tberk.com',
}

/** The domain of its own a port is served on, or `null` for a port of the sea's subdomains. */
export function portDomainOf(id: string): string | null {
  return Object.hasOwn(PORT_DOMAINS, id) ? PORT_DOMAINS[id]! : null
}

/** The module's `customDomains`: each port's own domain, mapped to the port. */
export function customDomainsOf(domains: Readonly<Record<string, string>> = PORT_DOMAINS): Record<string, string> {
  return Object.fromEntries(Object.entries(domains).map(([id, host]) => [host, id]))
}

/** How a host resolved, as far as links between the hosts of the sea need it. */
export type SeaTenancy
  = | { state: 'apex' | 'tenant', host?: string | null, rootDomain?: string }
    | { state: 'unknown', host: string | null }

/**
 * The root domain of the sea a host belongs to, for links between the apex
 * and the ports.
 *
 * The apex and a port take it from their resolution, which names the root
 * domain the host is or is below. A port on a domain of its own has none
 * there, and belongs to the sea of `leaking.fyi`, the only one its domain is
 * served for. An unknown host's resolution names no root domain, so for an
 * uncharted subdomain, one label under it, it is the host without its first
 * label. A host that is a bare domain, such as `example.com`, has none.
 */
export function rootDomainOf(tenancy: SeaTenancy | null): string | null {
  if (!tenancy)
    return null
  if (tenancy.state !== 'unknown') {
    if (tenancy.rootDomain)
      return tenancy.rootDomain
    const onOwnDomain = tenancy.state === 'tenant' && !!tenancy.host && Object.values(PORT_DOMAINS).includes(tenancy.host)
    return onOwnDomain ? SEA_ROOT_DOMAIN : null
  }
  const rest = tenancy.host?.slice(tenancy.host.indexOf('.') + 1)
  if (!tenancy.host?.includes('.') || !rest || (!rest.includes('.') && rest !== 'localhost'))
    return null
  return rest
}

/**
 * The host a port is reached on from a host under `rootDomain`: its own
 * domain under the sea's root domain, and `<id>.<rootDomain>` otherwise.
 * Every link to a port, every docking ticket's destination and every host the
 * leak report checks comes from here, so no other code joins the two.
 */
export function portHost(id: string, rootDomain: string): string {
  const domain = rootDomain === SEA_ROOT_DOMAIN ? portDomainOf(id) : null
  return domain ?? `${id}.${rootDomain}`
}

/**
 * The origin of a port, as `portHost` names its host. A port on the sea's
 * subdomains takes the scheme and port of the current request, as `originFor`
 * does; a port's own domain is served over HTTPS on the default port.
 */
export function portOrigin(requestUrl: URL, id: string, rootDomain: string): string {
  const host = portHost(id, rootDomain)
  return host === portDomainOf(id) ? `https://${host}` : originFor(requestUrl, host)
}

/**
 * The other hosts that answer as a port under `rootDomain`: the subdomain of
 * a port on a domain of its own, which redirects its pages there but still
 * answers its API. None under any other root domain, where the subdomain is
 * the port's only host.
 */
export function portAliasHosts(rootDomain: string): string[] {
  return rootDomain === SEA_ROOT_DOMAIN ? Object.keys(PORT_DOMAINS).map(id => `${id}.${rootDomain}`) : []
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
