import { fetchWithHost as fetchHost } from 'nuxt-tenancy/test-utils/e2e'

export type { HostResponse } from 'nuxt-tenancy/test-utils/e2e'

/** Simulate the scheme supplied by the production proxy. Local builds use HTTP. */
export function fetchWithHost(
  path: string,
  host: string,
  headers: Record<string, string> = {},
  options: { method?: string, body?: string } = {},
) {
  const local = /(?:^|\.)localhost(?::\d+)?$/.test(host)
  return fetchHost(path, host, { ...options, headers: { 'x-forwarded-proto': local ? 'http' : 'https', ...headers } })
}
