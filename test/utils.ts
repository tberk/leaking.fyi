import { request } from 'node:http'
import { url } from '@nuxt/test-utils/e2e'
import type { HostResponse } from 'nuxt-tenancy/test-utils/e2e'
import { fetchWithHost as fetchHost } from 'nuxt-tenancy/test-utils/e2e'
import { splitPlace } from '../shared/utils/hosts'

export type { HostResponse }

/**
 * Requests a path from the test server as a place of the sea, with any other
 * headers, such as `Accept: text/html` for the HTML of an error page: Nuxt
 * Tenancy's `fetchWithHost`, which sends the `Host` header that `fetch` drops,
 * for a place rather than a host. A place may carry the path prefix of a port
 * in the bay, such as `leaking.fyi/calmcove`, which the path is requested below.
 */
export function fetchWithHost(
  path: string,
  place: string,
  headers: Record<string, string> = {},
  options: { method?: string, body?: string } = {},
): Promise<HostResponse> {
  const { host, prefix } = splitPlace(place)
  return fetchHost(prefix + path, host, { ...options, headers })
}

/** A response of the test server with its body as bytes, for images. */
export interface HostBytesResponse {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: Buffer
}

/**
 * Requests a path as a place of the sea, as `fetchWithHost` does, and keeps
 * the body as bytes: the module's helper reads every body as text.
 */
export function fetchBytesWithHost(path: string, place: string, headers: Record<string, string> = {}): Promise<HostBytesResponse> {
  const { host, prefix } = splitPlace(place)
  return new Promise((resolve, reject) => {
    const req = request(new URL(url(prefix + path)), { headers: { ...headers, host } }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }))
    })
    req.on('error', reject)
    req.end()
  })
}
