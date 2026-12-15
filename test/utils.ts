import { request } from 'node:http'
import { url } from '@nuxt/test-utils/e2e'
import { splitPlace } from '../shared/utils/hosts'

export interface HostResponse {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: string
}

/**
 * Requests a path from the test server with the given `Host` header, and any
 * other headers, such as `Accept: text/html` for the HTML of an error page.
 * The host may be a place with the path prefix of a port in the bay, such as
 * `leaking.fyi/calmcove`, which the path is requested below.
 *
 * `fetch` (undici) does not let callers set `Host`, and `*.localhost` does not
 * resolve on every CI runner, so this goes to the server's loopback address
 * through `node:http`.
 */
export function fetchWithHost(
  path: string,
  place: string,
  headers: Record<string, string> = {},
  options: { method?: string, body?: string } = {},
): Promise<HostResponse> {
  const { host, prefix } = splitPlace(place)
  return new Promise((resolve, reject) => {
    const req = request(new URL(url(prefix + path)), { method: options.method ?? 'GET', headers: { ...headers, host } }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        body += chunk
      })
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }))
    })
    req.on('error', reject)
    req.end(options.body)
  })
}

/** A response of the test server with its body as bytes, for images. */
export interface HostBytesResponse {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: Buffer
}

/** Requests a path with the given `Host` header, as `fetchWithHost` does, and keeps the body as bytes. */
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
