import type { TavernRumour, TradeSide } from '#shared/types/market'
import type { GoodId } from '#shared/utils/goods'

/**
 * Sentences put together from what the API answers: goods, sides and counts
 * travel as ids and numbers, and are told in the page's language here, where
 * they are shown. Each takes the `t` of `useI18n()`.
 */
type Translate = ReturnType<typeof useI18n>['t']

/** A number of units of a good, such as "3 fish" or "3 Einheiten Fisch". */
export function goodsAmount(t: Translate, units: number, good: GoodId): string {
  return t('amount.goods', { n: units, good: t(`goodsInText.${good}`) }, units)
}

/** A number of coins, such as "1 coin" or "12 coins". */
export function coinsAmount(t: Translate, coins: number): string {
  return t('amount.coins', { n: coins }, coins)
}

/** A trade as the ledger tells it, such as "Bought 3 fish for 12 coins". */
export function describeTrade(t: Translate, trade: { side: TradeSide, units: number, good: GoodId, total: number }): string {
  return t(`trade.${trade.side}`, { amount: goodsAmount(t, trade.units, trade.good), price: coinsAmount(t, trade.total) })
}

/** How old a rumour is, as the tavern says it: "heard just now", "heard 5 min ago", "heard 2 h ago". */
export function rumourAge(t: Translate, minutes: number): string {
  if (minutes < 1)
    return t('tavern.age.now')
  if (minutes < 60)
    return t('tavern.age.minutes', { n: Math.floor(minutes) })
  return t('tavern.age.hours', { n: Math.floor(minutes / 60) })
}

/** What a rumour says, such as "At Kelpford, fish sells for 6 coins a unit." */
export function rumourText(t: Translate, rumour: Pick<TavernRumour, 'name' | 'good' | 'side' | 'price'>): string {
  const good = t(`goodsInText.${rumour.good}`)
  if (rumour.price === null)
    return t('tavern.rumour.soldOut', { port: rumour.name, good })
  return t(`tavern.rumour.${rumour.side}`, { port: rumour.name, good, price: coinsAmount(t, rumour.price) })
}
