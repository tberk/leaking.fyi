import type { LeakCheck } from '../../shared/types/leaks'
import type { SitemapSide } from '../../shared/utils/site'
import type { Canary, ReadPath, Reply } from './common'
import { errorDetail, formatList, jsonBody, record } from './common'

export const SCANNED_PATHS = ['/__tenancy', '/api/ports', '/api/today', '/market', '/captains', '/dashboard', '/api/operator'] as const
type ScannedPath = typeof SCANNED_PATHS[number]

/** Scan before validating or parsing so even a failed probe contributes its error bodies. */
export function canaryScan(canaries: Canary[]) {
  const found = new Set<string>()
  const paths = new Set<string>()
  function inspect(path: string, body: string | Buffer) {
    paths.add(path)
    for (const canary of canaries) {
      if (body.includes(canary.value))
        found.add(`the canary of ${canary.port} in ${path}`)
    }
  }

  function result(problems: string[]): LeakCheck {
    if (found.size)
      problems.unshift(`Found ${[...found].join(', ')}.`)
    if (problems.length)
      return { id: 'payload', status: 'fail', detail: problems.join(' ') }
    return {
      id: 'payload',
      status: 'pass',
      detail: `The public routes returned the expected responses. None of the ${canaries.length} private canaries appeared in responses from ${formatList([...paths], 'or')}.`,
    }
  }
  return { inspect, result }
}

function portList(value: unknown) {
  return Array.isArray(value) && value.length > 0 && value.every(port =>
    record(port) && typeof port.id === 'string' && !!port.id && record(port.public)
    && typeof port.public.name === 'string' && typeof port.url === 'string' && URL.canParse(port.url))
}

export function closedMarket(reply: Reply) {
  return reply.status === 200 && reply.body.includes('data-testid="market-closed"')
    && reply.body.includes('data-reason="no-captain"') && !reply.body.includes('data-market-board')
}

interface Target {
  host: string
  port: string | null
  side: SitemapSide
}

function expectedStatus(path: ScannedPath, side: SitemapSide) {
  switch (path) {
    case '/market': return side === 'port' ? 200 : 404
    case '/dashboard': return side === 'port' ? 403 : 404
    case '/captains': return side === 'apex' ? 200 : 404
    case '/api/operator': return side === 'neither' ? 200 : 404
    default: return 200
  }
}

function expectedBody(path: ScannedPath, reply: Reply, { host, port, side }: Target) {
  if (path === '/captains' || path === '/market' || path === '/dashboard') {
    if (reply.status === 404)
      return reply.body.includes('data-testid="error-title"')
    if (path === '/market')
      return closedMarket(reply)
    if (path === '/dashboard')
      return reply.body.includes('data-testid="dashboard-refused"') && !reply.body.includes('data-testid="dashboard-settings"')
    return reply.body.includes('data-testid="standings-today"')
  }

  const data = jsonBody(reply)
  if (path === '/api/ports')
    return portList(data)
  if (!record(data))
    return false
  switch (path) {
    case '/__tenancy': {
      const state = { port: 'tenant', apex: 'apex', neither: 'reserved' }[side]
      const tenantMatches = port === null
        ? data.tenant === null
        : record(data.tenant) && data.tenant.id === port && record(data.tenant.public)
      return tenantMatches && record(data.tenancy) && data.tenancy.state === state && data.tenancy.host === host
        && data.tenancy.tenantId === port
    }
    case '/api/today': {
      const event = data.event
      return typeof data.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.day)
        && (event === null || (record(event) && typeof event.port === 'string' && typeof event.name === 'string'
          && typeof event.kind === 'string' && ['festival', 'storm', 'blockade'].includes(event.kind)))
    }
    case '/api/operator':
      return side === 'neither'
        ? portList(data.ports) && Number.isInteger(data.foundedLimit) && record(data.lookup) && Number.isInteger(data.lookup.lookups)
        : data.statusCode === 404 && data.error === true && !('ports' in data)
  }
}

export async function checkPayload(target: Target, fetch: ReadPath, scan: ReturnType<typeof canaryScan>) {
  const problems: string[] = []
  for (const path of SCANNED_PATHS) {
    try {
      const reply = await fetch(path)
      const expected = expectedStatus(path, target.side)
      if (reply.status !== expected)
        problems.push(`${path} answered ${reply.status}, expected ${expected}.`)
      else if (!expectedBody(path, reply, target))
        problems.push(`${path} returned an unexpected response body (${reply.status}).`)
    }
    catch (error) {
      problems.push(`${path} failed. ${errorDetail(error)}`)
    }
  }
  return scan.result(problems)
}
