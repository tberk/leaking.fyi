import type { TavernRumour } from '../types/market'
import { GOODS } from './goods'

/** How old a rumour is, as the tavern says it: "heard just now", "heard 5 min ago", "heard 2 h ago". */
export function rumourAge(minutes: number): string {
  if (minutes < 1)
    return 'heard just now'
  if (minutes < 60)
    return `heard ${Math.floor(minutes)} min ago`
  return `heard ${Math.floor(minutes / 60)} h ago`
}

/** What a rumour says, such as "At Kelpford, fish sells for 6 coins a unit." */
export function rumourText(rumour: Pick<TavernRumour, 'name' | 'good' | 'side' | 'price'>): string {
  const good = GOODS[rumour.good].name.toLowerCase()
  if (rumour.price === null)
    return `At ${rumour.name}, ${good} is sold out.`
  return rumour.side === 'buy'
    ? `At ${rumour.name}, ${good} sells for ${rumour.price} ${coins(rumour.price)} a unit.`
    : `At ${rumour.name}, they pay ${rumour.price} ${coins(rumour.price)} a unit for ${good}.`
}

function coins(count: number): string {
  return count === 1 ? 'coin' : 'coins'
}
