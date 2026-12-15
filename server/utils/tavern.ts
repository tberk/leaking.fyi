import type { TenantStorage } from '#tenancy'
import type { Rumour, TavernRumour } from '../../shared/types/market'
import type { Stock } from './economy'
import { buyPrice, rumourSubject, sellPrice } from './economy'
import { listSeededPorts } from './ports'

/**
 * A port's tavern: one rumour a day about another port's price for one good.
 *
 * This is the one place where a port reads another port's data, on purpose.
 * Which port and good come from the day's seed; the price is read inside
 * `runWithTenant()` as the other port, from its own cached price table and
 * its own tenant storage, the first time the day's rumour is asked for. The
 * tavern keeps it in its own tenant storage with the time it was heard, so the
 * rumour grows old as the real price moves on.
 */

/** The storage key of a day's rumour. */
export function rumourKey(day: string): string {
  return `rumour:${day}`
}

/** Rumours being heard right now, so two first requests read the price once. */
const hearing = new Map<string, Promise<Rumour | null>>()

/**
 * Reads `subject.port`'s price of `subject.good` as that port: its day price
 * table and its stock as they stand now.
 */
async function readPriceAt(subject: Pick<Rumour, 'port' | 'good' | 'side'>, day: string): Promise<number | null> {
  return runWithTenant(subject.port, async () => {
    const prices = await getDayMarket(undefined, day)
    if (!prices)
      return null
    const stock = (await readStock(useTenantStorage<Stock>('market'), day, prices))[subject.good]
    const good = prices[subject.good]
    if (subject.side === 'sell')
      return sellPrice(good, stock)
    return stock > 0 ? buyPrice(good, stock) : null
  })
}

/**
 * The day's rumour in the tavern of `port`: the stored one, or heard now and
 * stored. `null` without a seed, or with no other port at sea. Rumours go
 * round the seeded ports only: a founded port's tavern hears none, and no
 * tavern hears of a founded port.
 */
export async function hearRumour(tavern: TenantStorage<Rumour>, port: string, day: string, now = new Date()): Promise<Rumour | null> {
  const stored = await tavern.getItem<Rumour>(rumourKey(day))
  if (stored)
    return stored

  const key = `${port}|${day}`
  let heard = hearing.get(key)
  if (!heard) {
    heard = (async () => {
      const seed = useDaySeed()
      const seeded = listSeededPorts().map(other => other.id)
      const subject = seed && seeded.includes(port) && rumourSubject(seed, seedDayOf(day), port, seeded)
      if (!subject)
        return null
      const rumour: Rumour = { ...subject, price: await readPriceAt(subject, day), heardAt: now.toISOString() }
      await tavern.setItem(rumourKey(day), rumour)
      // Rumours of earlier days are stale: the tavern keeps today's only.
      for (const old of await tavern.getKeys('rumour')) {
        if (old !== rumourKey(day))
          await tavern.removeItem(old)
      }
      return rumour
    })().finally(() => hearing.delete(key))
    hearing.set(key, heard)
  }
  return heard
}

/** A rumour as the tavern tells it at `now`: with its port's name and its age. */
export function tellRumour(rumour: Rumour, now = new Date()): TavernRumour {
  const name = listSeededPorts().find(other => other.id === rumour.port)?.public.name ?? rumour.port
  const ageMinutes = Math.max(0, Math.floor((now.getTime() - Date.parse(rumour.heardAt)) / 60_000))
  return { ...rumour, name, ageMinutes }
}
