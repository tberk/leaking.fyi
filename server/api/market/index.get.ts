import type { MarketClosedData, MarketResponse } from '../../../shared/types/market'
import { utcDay } from '../../../shared/utils/captains'

/**
 * The port's market: prices, stock, the harbour fee and the ledger. Told only
 * to a ship docked here; a captain whose ship is elsewhere or at sea, and a
 * visitor without a captain, are told nothing of it.
 */
export default defineEventHandler(async (event): Promise<MarketResponse> => {
  assertPagePort(event)
  const session = getSessionCaptain(event)
  if (!session)
    throw createError({ status: 401, statusText: 'No captain is signed on at this host' })

  const market = usePortMarket(event)
  const { row } = session
  if (row.port !== market.port.id) {
    const data: MarketClosedData = row.port === null ? { market: 'at-sea' } : { market: 'elsewhere', port: row.port }
    throw createError({ status: 403, statusText: 'The market answers only a ship docked here', data })
  }

  const day = utcDay(new Date())
  const prices = await market.day(day)
  if (!prices)
    throw createError({ status: 503, statusText: 'The market is closed at the moment' })
  return buildMarket({ ...market, market: prices, row, day })
})
