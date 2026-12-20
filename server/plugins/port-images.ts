// A signature covers the image options. A valid URL can outlive a founding
// or be requested on another site, so check the port before any cache hit.
export default defineNitroPlugin((nitro) => {
  // Keep the checked origin buffer cache, but override its immutable headers
  // after both hits and misses. A reusable address can change hands.
  nitro.hooks.hook('beforeResponse', (event) => {
    const publication = event.path.startsWith('/_og/') || /^\/robots\.txt(?:\?|$)/.test(event.path)
    if (publication && getTenant(event)?.public.founded)
      setResponseHeader(event, 'cache-control', 'no-store')
  })

  nitro.hooks.hook('nuxt-og-image:context', ({ e, options }) => {
    const port = getTenant(e)
    if (port?.public.founded) {
      if (options.props?.portId !== port.id || options.props.flag !== port.private.editableFlag)
        throw createError({ status: 404 })
      return
    }

    // The leak report requests the same signed path on two permanent sites.
    // Each must draw its own flag as well as its own name.
    options.props = { ...options.props, flag: port?.public.flag }
  })
})
