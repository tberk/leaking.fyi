import { isLoopbackHost } from '../../shared/utils/hosts'
import type { SitemapSide } from '../../shared/utils/site'

/** A port's canary: a server-only value that must never be in a response. */
export interface Canary {
  port: string
  value: string
}

/**
 * The scheme an in-process request names for `host`: the one its visitors
 * use, `https` in production and `http` in development and on a local host.
 * Cached routes keep an entry per scheme (`trustForwardedProto`), so the leak
 * report must ask for the entries that visitors are handed.
 */
export function visitorProtocol(host: string, production: boolean = !import.meta.dev): 'http' | 'https' {
  return production && !isLoopbackHost(host) ? 'https' : 'http'
}

// SEO probes use default ports. Only the live Tide Report probe includes
// the browser's local port to compare its cache entry.
export function siteOrigin(host: string) {
  return `${visitorProtocol(host)}://${host}`
}

export interface LeakSite {
  host: string
  side: SitemapSide
  compareHost: string
  rootDomain: string
}

/** A request the leak report makes. */
export interface PathInit {
  method?: string
  headers?: Record<string, string>
  body?: string
}

/**
 * Fetches a path of this app as the host under test, without the cookies of
 * whoever asked for the report: the checks act as a stranger of their own.
 */
export type PathFetcher = (path: string, init?: PathInit) => Promise<Response>

/** Fetches a path of this app as another host of the sea. */
export type HostFetcher = (host: string, path: string, init?: PathInit) => Promise<Response>

export interface Reply {
  status: number
  headers: Headers
  body: string
}

export type ReadPath = (path: string, init?: PathInit) => Promise<Reply>

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function jsonBody(reply: Reply): unknown {
  if (reply.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return
  try {
    return JSON.parse(reply.body)
  }
  catch {
    // Syntax errors can include the response body. Never publish them.
    return undefined
  }
}

export function nonPortName(site: LeakSite) {
  return site.side === 'neither' ? 'the reserved operator' : 'the apex'
}

export function scopeDenied(reply: Reply) {
  return reply.status === 404 && reply.body.trim() === 'Not Found'
}

export function formatList(items: string[], conjunction: 'and' | 'or' = 'or'): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${conjunction} ${items.at(-1)}`
}

// Reports are public and persisted. Only publish diagnostics written for them.
export class ProbeFailure extends Error {}

export function errorDetail(error: unknown): string {
  return error instanceof ProbeFailure ? `The check could not run: ${error.message}.` : 'The check could not run.'
}
