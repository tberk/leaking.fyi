import { isEvent } from 'h3'

// Site Config 5.2 uses Nuxt's dev listener (often 127.0.0.1) for bare
// localhost, even for an in-process request with no port. Restore the real
// local authority before Tenancy compares it with the Sitemap origin.
// Leave alias and tenant selection to Tenancy. Never use a forwarded host.
export default defineNitroPlugin((nitro) => {
  if (!import.meta.dev)
    return

  nitro.hooks.hook('site-config:init', ({ event }) => {
    if (!isEvent(event))
      return
    const host = getRequestHeader(event, 'host')
    if (host && /^localhost(?::\d+)?$/i.test(host)) {
      const url = URL.parse(`${getRequestProtocol(event)}://${host}`)
      if (url)
        event.context.siteConfigNitroOrigin = url.href
    }
  })
})
