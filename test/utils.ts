import { request } from 'node:http'
import { url } from '@nuxt/test-utils/e2e'

export interface HostResponse {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: string
}

/**
 * Requests a path from the test server with the given `Host` header, and any
 * other headers, such as `Accept: text/html` for the HTML of an error page.
 *
 * `fetch` (undici) does not let callers set `Host`, and `*.localhost` does not
 * resolve on every CI runner, so this goes to the server's loopback address
 * through `node:http`.
 */
export function fetchWithHost(
  path: string,
  host: string,
  headers: Record<string, string> = {},
  options: { method?: string, body?: string } = {},
): Promise<HostResponse> {
  return new Promise((resolve, reject) => {
    const req = request(new URL(url(path)), { method: options.method ?? 'GET', headers: { ...headers, host } }, (res) => {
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
