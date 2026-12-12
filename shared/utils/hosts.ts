/**
 * The root domain a host sits under, for links between the apex and the ports.
 *
 * On the apex the resolution names its root domain. A port from the
 * `subdomain` resolver, and an uncharted subdomain, is one label under it, so
 * the root domain is the host without its first label. A host that is a bare
 * domain, such as `example.com`, has none.
 */
export function rootDomainOf(
  tenancy: { state: 'apex', rootDomain: string } | { state: 'tenant' | 'unknown', host: string | null } | null,
): string | null {
  if (!tenancy)
    return null
  if (tenancy.state === 'apex')
    return tenancy.rootDomain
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
