/**
 * The site config of the hosts that are no port: the apex, `www`, the
 * operator host and uncharted waters (see `hostSiteOf`). A port's comes from
 * Nuxt Tenancy, which applies it before this middleware runs, so this one
 * only adds to the apex's for the other hosts.
 */
export default defineEventHandler((event) => {
  const site = hostSiteOf(getTenancy(event))
  if (!site)
    return

  const { host, ...rest } = site
  updateSiteConfig(event, {
    _context: 'leaking.fyi:host',
    url: siteOrigin({
      host,
      hostHeader: getRequestHeader(event, 'host'),
      requestProtocol: getRequestURL(event).protocol,
      production: !import.meta.dev,
    }),
    ...rest,
  })
})
