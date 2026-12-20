import type { LeakCheck } from '../../shared/types/leaks'
import type { LeakSite, ReadPath } from './common'
import { formatList, jsonBody, nonPortName, record, scopeDenied } from './common'
import { closedMarket } from './payload'

export async function checkLedger(options: {
  port: string | null
  site: LeakSite
  fetch: ReadPath
  jar: Record<string, string> | null
}): Promise<LeakCheck> {
  const { port, site, fetch, jar } = options
  const result = (status: LeakCheck['status'], detail: string): LeakCheck => ({ id: 'ledger', status, detail })
  const stranger = await fetch('/api/market')
  if (port === null) {
    return scopeDenied(stranger)
      ? result('pass', `The market API returned 404 on ${nonPortName(site)}. There was no ledger to read.`)
      : result('fail', `/api/market answered ${stranger.status} on ${nonPortName(site)}, expected a scope denial (404).`)
  }
  if (stranger.status !== 401)
    return result('fail', `/api/market answered ${stranger.status} to a stranger, where 401 was expected.`)
  const denial = jsonBody(stranger)
  if (!record(denial) || denial.statusCode !== 401 || denial.error !== true || 'goods' in denial || 'ledger' in denial)
    return result('fail', '/api/market returned an unexpected denial to a stranger.')
  const page = await fetch('/market')
  if (!closedMarket(page))
    return result('fail', `The market page did not show a closed market to a stranger (${page.status}).`)
  if (!jar)
    return result('fail', 'The check needs a captain of its own, and none could be signed on.')

  const own = await fetch('/api/market', { headers: jar })
  if (own.status !== 200)
    return result('fail', `/api/market answered ${own.status} to a captain docked here.`)
  const market = jsonBody(own)
  if (!record(market) || typeof market.port !== 'string')
    return result('fail', '/api/market answered with the market of no port.')
  if (market.port !== port)
    return result('fail', `/api/market answered with the market of ${market.port}.`)
  if (!Array.isArray(market.goods) || !Array.isArray(market.ledger))
    return result('fail', '/api/market answered without goods or a ledger.')

  const foreign = new Set<string>()
  for (const entry of market.ledger) {
    if (!record(entry) || typeof entry.port !== 'string' || !entry.port)
      return result('fail', 'A ledger entry did not identify its port.')
    if (entry.port !== port)
      foreign.add(entry.port)
  }
  if (foreign.size)
    return result('fail', `The ledger of ${port} holds trades made in ${formatList([...foreign], 'and')}.`)
  const count = market.ledger.length
  const observed = count === 1
    ? `The only returned trade named ${port}.`
    : count > 1
      ? `All ${count} returned trades named ${port}.`
      : `The ledger for ${port} was empty.`
  return result('pass', `${observed} Without a session the API returned 401 and the market page showed no board.`)
}
