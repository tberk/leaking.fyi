import type { MarketClosedReason, MarketView, SeaEvent } from '../types/market'

const CLOSED_REASONS = new Set<MarketClosedReason>(['no-captain', 'elsewhere', 'at-sea'])

/**
 * The closed market a refusal of `/api/market` stands for, or `null` when it
 * is another error: 401 without a captain, 403 with the reason in `data` when
 * the ship is not docked here.
 */
export function closedMarketView(status: number, data: unknown): Extract<MarketView, { open: false }> | null {
  if (status === 401)
    return { open: false, reason: 'no-captain' }
  // The data of an error from a server route can arrive as JSON text.
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    }
    catch {
      return null
    }
  }
  const value = data as { market?: unknown, port?: unknown } | null
  if (status !== 403 || !value || typeof value !== 'object' || !CLOSED_REASONS.has(value.market as MarketClosedReason))
    return null
  return {
    open: false,
    reason: value.market as MarketClosedReason,
    ...(typeof value.port === 'string' && { port: value.port }),
  }
}

/** Whether ships may sail to `port` on a day: not while it is blockaded. */
export function isBlockaded(port: string, event: SeaEvent | null): boolean {
  return event?.kind === 'blockade' && event.port === port
}
