import type { TradeRequest, TradeResponse } from '../../../shared/types/market'
import { HOLD_SIZE, utcDay } from '../../../shared/utils/captains'
import { GOODS } from '../../../shared/utils/goods'

const REFUSALS: Record<TradeRefusal, { status: number, statusText: string }> = {
  'no-captain': { status: 401, statusText: 'No captain is signed on at this host' },
  'elsewhere': { status: 403, statusText: 'The market answers only a ship docked here' },
  'at-sea': { status: 403, statusText: 'The market answers only a ship docked here' },
  'coins': { status: 422, statusText: 'Not enough coins' },
  'hold': { status: 422, statusText: 'Not enough room in the hold' },
  'aboard': { status: 422, statusText: 'Not that many units aboard' },
}

function isWholeNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

/** The body of a trade: a good, a side, a number of units and the total quoted for them. */
function readTrade(body: unknown): TradeRequest | false {
  if (!body || typeof body !== 'object')
    return false
  const { good, side, units, total } = body as Record<string, unknown>
  if (typeof good !== 'string' || !Object.hasOwn(GOODS, good))
    return false
  if (side !== 'buy' && side !== 'sell')
    return false
  if (!isWholeNumber(units, 1, HOLD_SIZE) || !isWholeNumber(total, 0, Number.MAX_SAFE_INTEGER))
    return false
  return { good: good as TradeRequest['good'], side, units, total }
}

/**
 * Buys from the port's market or sells to it, for a ship docked here. The
 * trade goes through at the total the captain was quoted, or not at all:
 * when another trade moved the price since, it is refused, and the captain
 * sees the new prices. Each unit traded moves the port's stock, and with it
 * the price of the next; the trade and the move of the stock are written in
 * one transaction, so neither is kept without the other.
 */
export default defineEventHandler(async (event): Promise<TradeResponse> => {
  assertSameOrigin(event)
  assertPagePort(event)
  const request = await readValidatedBody(event, readTrade)

  const now = new Date()
  const session = getSessionCaptain(event, now)
  if (!session)
    throw createError(REFUSALS['no-captain'])
  limitTrades(event, session.row.id)

  const market = usePortMarket(event)
  // Don't reveal whether a quote still holds to a ship that has left.
  // makeTrade checks again inside the transaction after the stock lock.
  if (session.row.port !== market.port.id)
    throw createError(REFUSALS[session.row.port === null ? 'at-sea' : 'elsewhere'])

  const day = utcDay(now)
  const prices = await market.day(day)
  if (!prices)
    throw createError({ status: 503, statusText: 'The market is closed at the moment' })

  return withStockLock(market.port.id, async () => {
    const stock = await readStock(market.stock, day, prices)
    const quote = quoteTrade(prices[request.good], stock[request.good], request.side, request.units)
    if (!quote)
      throw createError({ status: 409, statusText: 'The port has not that many in stock', data: { market: 'moved' } })
    if (quote.total !== request.total)
      throw createError({ status: 409, statusText: 'The price has moved', data: { market: 'moved' } })

    // The ledger row and the move of the stock are one transaction.
    const moved = { ...stock, [request.good]: quote.stock }
    const result = makeTrade(useDatabase(), market.ledger, {
      captain: session.row.id,
      ...request,
      now,
      alongside: tx => market.writeStock(tx, day, moved),
    })
    if (!result.ok)
      throw createError(REFUSALS[result.reason])

    setResponseStatus(event, 201)
    return {
      trade: toLedgerEntry(result.trade),
      market: await buildMarket({ ...market, market: prices, row: result.row, day }),
    }
  })
})
