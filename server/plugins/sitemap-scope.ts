/**
 * Each host's sitemap lists only the pages that host serves, as the route
 * scoping guide shows: the sitemap module lists every page of the app on
 * every host, so the apex's pages are taken out of a port's sitemap and a
 * port's out of the apex's. The operator host, a reserved subdomain, is on
 * neither side and keeps only the pages with no scope. The URLs of a port in
 * the bay start with its prefix, which the app's paths do not have.
 */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('sitemap:resolved', (ctx) => {
    const tenancy = getTenancy(ctx.event)
    const side = tenancy?.state === 'tenant'
      ? 'port'
      : tenancy?.state === 'apex' && !tenancy.reserved ? 'apex' : 'neither'
    const prefix = (tenancy?.state === 'tenant' && tenancy.pathPrefix) || ''
    ctx.urls = ctx.urls.filter((url) => {
      const path = new URL(url.loc, 'http://localhost').pathname
      const below = prefix && (path === prefix || path.startsWith(`${prefix}/`)) ? path.slice(prefix.length) || '/' : path
      return inSitemapOf(side, below)
    })
  })
})
