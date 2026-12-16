/**
 * The site config of the hosts that are no port, where the app has something
 * to add to what Nuxt Tenancy sets before this middleware runs (see
 * `hostSiteOf`): the URL `www` and an unknown host name, and the name and
 * indexing of the operator host.
 */
export default defineEventHandler((event) => {
  const site = hostSiteOf(getTenancy(event))
  if (!site)
    return

  const { host, ...rest } = site
  updateSiteConfig(event, {
    _context: 'leaking.fyi:host',
    ...(host && {
      url: siteOrigin({
        host,
        hostHeader: getRequestHeader(event, 'host'),
        requestProtocol: getRequestURL(event).protocol,
        production: !import.meta.dev,
      }),
    }),
    ...rest,
  })
})
