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

/**
 * Ports in the capital's bay, by id: they have no host of their own, and live
 * in the path of the sea's root domain, `leaking.fyi/<id>`, where the `path`
 * resolver finds them. An id is the first segment of every path of its port,
 * so it must never be the first segment of a route of the app, nor a locale
 * code: on the root domain it would hide the apex's page of that name.
 */
export const BAY_PORTS: readonly string[] = ['calmcove']

/** Whether a port lives in the capital's bay, in the path of the root domain. */
export function isBayPort(id: string): boolean {
  return BAY_PORTS.includes(id)
}

/** The path prefix of a port: `/<id>` for a port in the bay, and none for a port on a host of its own. */
export function portPathPrefix(id: string): string {
  return isBayPort(id) ? `/${id}` : ''
}

/** How a host resolved, as far as links between the hosts of the sea need it. */
export type SeaTenancy
  = | { state: 'apex' | 'tenant', host?: string | null, rootDomain?: string, pathPrefix?: string }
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
 * domain under the sea's root domain, the root domain itself for a port in
 * the bay, and `<id>.<rootDomain>` otherwise. Every link to a port, every
 * docking ticket's destination and every host the leak report checks comes
 * from here, through `portPlace` and `portBase`, so no other code joins them.
 */
export function portHost(id: string, rootDomain: string): string {
  if (isBayPort(id))
    return rootDomain
  const domain = rootDomain === SEA_ROOT_DOMAIN ? portDomainOf(id) : null
  return domain ?? `${id}.${rootDomain}`
}

/**
 * The origin of a port, as `portHost` names its host. A port on the sea's
 * subdomains or in its bay takes the scheme and port of the current request,
 * as `originFor` does; a port's own domain is served over HTTPS on the
 * default port. A port in the bay shares the origin of the apex.
 */
export function portOrigin(requestUrl: URL, id: string, rootDomain: string): string {
  const host = portHost(id, rootDomain)
  return host === portDomainOf(id) ? `https://${host}` : originFor(requestUrl, host)
}

/**
 * Where a port is, written as its host followed by its path prefix, if any:
 * `saltwick.leaking.fyi`, `farisle.tberk.com` or `leaking.fyi/calmcove`.
 * Tickets and session cookies are bound to a place, as hosts no longer tell
 * the ports apart in the bay, and the leak report checks every place of the sea.
 */
export function portPlace(id: string, rootDomain: string): string {
  return portHost(id, rootDomain) + portPathPrefix(id)
}

/**
 * The URL every path of a port is joined to: its origin, and its path prefix
 * in the bay, without a trailing slash, such as `https://leaking.fyi/calmcove`.
 */
export function portBase(requestUrl: URL, id: string, rootDomain: string): string {
  return portOrigin(requestUrl, id, rootDomain) + portPathPrefix(id)
}

/** The place a request was resolved at: its host, and the path prefix of a port in the bay. */
export function placeOf(tenancy: { host?: string | null, pathPrefix?: string }): string {
  return (tenancy.host ?? '') + (tenancy.pathPrefix ?? '')
}

/** The host and the path prefix of a place, as `portPlace` writes it. */
export function splitPlace(place: string): { host: string, prefix: string } {
  const slash = place.indexOf('/')
  return slash === -1 ? { host: place, prefix: '' } : { host: place.slice(0, slash), prefix: place.slice(slash) }
}

/**
 * The place a URL is of: its hostname, followed by the path prefix of a port
 * in the bay when it is on `rootDomain` and below that prefix. `null` for
 * anything that is no URL.
 */
export function placeOfUrl(url: string, rootDomain: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  }
  catch {
    return null
  }
  if (parsed.hostname !== rootDomain)
    return parsed.hostname
  const bay = BAY_PORTS.find(id => parsed.pathname === `/${id}` || parsed.pathname.startsWith(`/${id}/`))
  return bay ? `${parsed.hostname}/${bay}` : parsed.hostname
}

/**
 * The other places that answer as a port under `rootDomain`, though they are
 * not its home: the subdomain of a port on a domain of its own, which
 * redirects its pages there but still answers its API, under the sea's root
 * domain; and, under any root domain, the subdomain of a port in the bay and
 * the bay on `www`, which redirect its pages to the bay and refuse the rest
 * (see `strayPortBase`).
 */
export function portAliasPlaces(rootDomain: string): string[] {
  const islands = rootDomain === SEA_ROOT_DOMAIN ? Object.keys(PORT_DOMAINS).map(id => `${id}.${rootDomain}`) : []
  const bay = BAY_PORTS.flatMap(id => [`${id}.${rootDomain}`, `www.${rootDomain}/${id}`])
  return [...islands, ...bay]
}

/** A port's resolution, as far as `strayPortBase` needs it. */
export interface PortTenancy {
  state: 'tenant'
  tenantId: string
  host: string
  resolver: string
  rootDomain?: string
  pathPrefix?: string
}

/**
 * The URL a request of a port belongs at, when it reached the port away from
 * its home, or `null` when it is at home.
 *
 * - A seeded port that is not in the bay, named in the path of the root
 *   domain, which the `path` resolver matches because every seeded port is in
 *   `tenants`: its home is its own host, such as `saltwick.leaking.fyi`.
 * - A port in the bay on its subdomain, which the `subdomain` resolver
 *   matches for the same reason, or in the path of `www`: its home is the
 *   bay, `leaking.fyi/<id>`. The module's `redirectToPrimaryHost` skips
 *   tenants in the path, so the app sends them itself.
 *
 * The far island's subdomain is not one: the module sends its pages on.
 */
export function strayPortBase(tenancy: PortTenancy, requestUrl: URL): string | null {
  const rootDomain = rootDomainOf(tenancy)
  if (!rootDomain)
    return null
  const id = tenancy.tenantId
  const strayInPath = tenancy.resolver === 'path' && !isBayPort(id)
  const strayFromBay = isBayPort(id) && placeOf(tenancy) !== portPlace(id, rootDomain)
  return strayInPath || strayFromBay ? portBase(requestUrl, id, rootDomain) : null
}

/** Whether a host is a loopback name, `localhost` or a host below it, served over plain HTTP in development and tests. */
export function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost')
}

/**
 * The scheme of links to `host`: `https:` in production, which is all the sea
 * is served on, and the request's own in development and on a local host.
 *
 * Not the request's alone: the leak report and `tenantFetch` request pages
 * in-process, as `http:` with no `X-Forwarded-Proto`, and a page they render
 * into the cache would hand `http:` links to every visitor until it expires.
 * Site config, and so the canonical URL, follows the same rule (`siteOrigin`).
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
