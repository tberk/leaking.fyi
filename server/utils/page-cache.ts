/**
 * Nuxt Tenancy 0.6 invalidates lookups separately from Nitro responses.
 * Founding, edits and retirement affect the chart HTML and its payload,
 * as well as a port's quay. Nitro hashes the request variants, so drop
 * every host's copies until these routes are uncached.
 */
export async function dropCachedQuays(): Promise<number> {
  const cache = useStorage('cache')
  const keys = (await cache.getKeys('nitro:routes:_')).filter(key =>
    key.startsWith('nitro:routes:_:index.') || key.startsWith('nitro:routes:_:_payloadjson.'),
  )
  await Promise.all(keys.map(key => cache.removeItem(key)))
  return keys.length
}
