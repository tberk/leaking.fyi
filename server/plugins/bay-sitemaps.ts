/**
 * The apex's `robots.txt` names the sitemap of every port in the capital's
 * bay. A port in the bay has its own `robots.txt` and sitemap below its
 * prefix, at `leaking.fyi/calmcove/sitemap.xml`, but crawlers read
 * `robots.txt` only at the root of a host, which is the apex's, as the site
 * config guide says. `www` names the apex's, and so the bay's too. The URLs
 * take the apex's site URL, which `server/middleware/site-config.ts` sets.
 */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('robots:config', (ctx) => {
    const tenancy = ctx.event && getTenancy(ctx.event)
    if (!ctx.event || tenancy?.state !== 'apex' || tenancy.reserved)
      return
    const base = getSiteConfig(ctx.event).url.replace(/\/+$/, '')
    ctx.sitemaps = [...ctx.sitemaps, ...BAY_PORTS.map(id => `${base}${portPathPrefix(id)}/sitemap.xml`)]
  })
})
