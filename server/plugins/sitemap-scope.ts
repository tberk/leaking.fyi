/**
 * Each host's sitemap lists only the pages that host serves, as the route
 * scoping guide shows: the sitemap module lists every page of the app on
 * every host, so the apex's pages are taken out of a port's sitemap and a
 * port's out of the apex's. The operator host, a reserved subdomain, is on
 * neither side and keeps only the pages with no scope.
 */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('sitemap:resolved', (ctx) => {
    const tenancy = getTenancy(ctx.event)
    const side = tenancy?.state === 'tenant'
      ? 'port'
      : tenancy?.state === 'apex' ? 'apex' : 'neither'
    ctx.urls = ctx.urls.filter((url) => {
      const path = new URL(url.loc, 'http://localhost').pathname
      return inSitemapOf(side, path)
    })
  })
})
