/**
 * The cached pages of `/`: the sea chart on the apex and the quay on each
 * port, kept per host by the `swr` route rule. A port's flag is in its quay's
 * HTML and payload, and every founded port's flag and spot are in the
 * chart's, so a change to a port, or its removal, must drop them for the next
 * request to render them anew; `invalidateTenant()` drops only the lookup
 * resolver's answer.
 *
 * Nitro keeps a route rule's cache under `nitro:routes:_:` in its `cache`
 * storage, one key per path and host, with the path's first characters
 * (`index` for `/`) and a hash of the host. The host's hash is Nitro's own,
 * so every host's `/` is dropped: each is rendered once more, which costs a
 * render per host and no more.
 */
export async function dropCachedQuays(): Promise<number> {
  const cache = useStorage('cache')
  const keys = (await cache.getKeys('nitro:routes:_')).filter(key => key.startsWith('nitro:routes:_:index.'))
  await Promise.all(keys.map(key => cache.removeItem(key)))
  return keys.length
}
