/**
 * Keeps the social image of a port in the bay below its prefix once, not twice.
 *
 * Nuxt Tenancy gives a port in the path a site URL with its prefix,
 * `https://leaking.fyi/calmcove`, and the app a base URL with it too,
 * `/calmcove/`. `nuxt-og-image` writes the image's path with the base URL and
 * then joins it to the site URL with the base again, so on a production
 * build the page names `https://leaking.fyi/calmcove/calmcove/_og/…`, which
 * answers 404. This runs after its own fix-up of the tag, which it adds once
 * the page has rendered, and drops the repeated prefix.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const tenancy = useTenancy()
  const prefix = tenancy.value?.state === 'tenant' ? tenancy.value.pathPrefix : undefined
  if (!prefix)
    return

  nuxtApp.hooks.hook('app:rendered', ({ ssrContext }) => {
    ssrContext?.head.use({
      key: 'leaking.fyi:og-image-prefix',
      hooks: {
        'tags:afterResolve': (ctx) => {
          for (const tag of ctx.tags) {
            const isImage = tag.tag === 'meta' && (tag.props.property === 'og:image' || tag.props.name === 'twitter:image')
            if (isImage && typeof tag.props.content === 'string')
              tag.props.content = withSinglePrefix(tag.props.content, prefix)
          }
        },
      },
    })
  })
})
