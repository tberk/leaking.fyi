import type { HostLeakReport, LeakCheck } from '../../shared/types/leaks'

/** A port's canary: a server-only value that must never be in a response. */
export interface Canary {
  port: string
  value: string
}

/** Fetches a path of this app as the host under test. */
export type PathFetcher = (path: string) => Promise<Response>

/** The responses searched for canaries, next to the page itself. */
export const SCANNED_PATHS = ['/__tenancy', '/api/ports'] as const

const RENDER_MARK_RE = /data-rendered-host="([^"]*)"[^>]*?data-rendered-at="([^"]*)"/

/**
 * Reads the render mark of `/`: the host the page was rendered for and when.
 * A cached copy keeps the mark of the render it came from.
 */
export function readRenderMark(html: string): { host: string, at: string } | null {
  const match = RENDER_MARK_RE.exec(html)
  return match ? { host: match[1]!, at: match[2]! } : null
}

/** Whether a `Vary` header names `host`. */
export function variesByHost(vary: string | null): boolean {
  return !!vary && vary.split(',').some(name => name.trim().toLowerCase() === 'host')
}

interface Page {
  path: string
  body: string
}

/**
 * The cached `/` belongs to this host: requested twice, so the second request
 * is answered from the cache, both copies must carry this host's render mark
 * and vary by host.
 */
async function checkCache(host: string, fetch: PathFetcher): Promise<{ check: LeakCheck, pages: Page[] }> {
  const pages: Page[] = []
  const marks: { host: string, at: string }[] = []
  const fail = (detail: string) => ({ check: { id: 'cache', status: 'fail', detail } satisfies LeakCheck, pages })

  for (let i = 0; i < 2; i++) {
    const res = await fetch('/')
    const body = await res.text()
    pages.push({ path: '/', body })
    if (!res.ok)
      return fail(`/ answered ${res.status}.`)
    const mark = readRenderMark(body)
    if (!mark)
      return fail('/ carries no render mark.')
    if (mark.host !== host)
      return fail(`/ was rendered for ${mark.host || 'no host'}.`)
    if (!variesByHost(res.headers.get('vary')))
      return fail('/ is cached without Vary: host.')
    marks.push(mark)
  }

  const [first, second] = [marks[0]!, marks[1]!]
  const detail = first.at === second.at
    ? `Both requests got this host's own cache entry, rendered at ${second.at}.`
    : `Rendered for this host at ${second.at}.`
  return { check: { id: 'cache', status: 'pass', detail }, pages }
}

/** No response holds a server-only value of any port. */
function checkPayload(pages: Page[], canaries: Canary[]): LeakCheck {
  const found: string[] = []
  for (const page of pages) {
    for (const canary of canaries) {
      if (page.body.includes(canary.value))
        found.push(`the canary of ${canary.port} in ${page.path}`)
    }
  }
  const paths = [...new Set(pages.map(page => page.path))]
  return found.length
    ? { id: 'payload', status: 'fail', detail: `Found ${[...new Set(found)].join(', ')}.` }
    : { id: 'payload', status: 'pass', detail: `No server-only value of any port in ${formatList(paths)}.` }
}

function formatList(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`
}

function errorDetail(error: unknown): string {
  return `The check could not run: ${error instanceof Error ? error.message : String(error)}.`
}

/** Runs the leak report for one host, with `fetch` requesting paths as that host. */
export async function checkHost(options: {
  host: string
  port: string | null
  fetch: PathFetcher
  canaries: Canary[]
  now?: () => Date
}): Promise<HostLeakReport> {
  const { host, port, fetch, canaries, now = () => new Date() } = options
  const checks: LeakCheck[] = []

  let pages: Page[] = []
  try {
    const cache = await checkCache(host, fetch)
    checks.push(cache.check)
    pages = cache.pages
  }
  catch (error) {
    checks.push({ id: 'cache', status: 'fail', detail: errorDetail(error) })
  }

  try {
    for (const path of SCANNED_PATHS) {
      const res = await fetch(path)
      pages.push({ path, body: await res.text() })
    }
    checks.push(checkPayload(pages, canaries))
  }
  catch (error) {
    checks.push({ id: 'payload', status: 'fail', detail: errorDetail(error) })
  }

  checks.push(
    { id: 'cookie', status: 'pending', detail: 'Captains have no session yet, so there is no cookie to scope.' },
    { id: 'ledger', status: 'pending', detail: 'No trades have been made yet, so there is no ledger to check.' },
  )

  return { host, port, checkedAt: now().toISOString(), checks }
}
