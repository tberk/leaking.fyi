import type { RandomIndex } from './captain-names'
import { cryptoRandomIndex } from './captain-names'

/**
 * The names of founded ports: a head and a tail from these lists, such as
 * `mistmoor`. Seeded ports have one word (`coral`, `gull`), and no head
 * repeats one, so the two kinds are easy to tell apart. A name is offered to
 * the founder and can be rerolled, never typed, so nothing a stranger writes
 * becomes a host or is shown. The name is the slug used for the first label of
 * its host, so every word is lower case letters only.
 *
 * The lists make 3,069 names, each one way only. A name of a port that is
 * gone rests for 30 days before it is founded again (`RETIRED_NAME_REST_MS`),
 * so the office runs out only if thousands of ports come and go in a month.
 */
export const PORT_NAME_HEADS = [
  'alder', 'amber', 'apple', 'ash', 'autumn', 'beach', 'bear', 'berry',
  'birch', 'bird', 'bright', 'cedar', 'cherry', 'clay', 'cloud', 'clover',
  'copper', 'crab', 'crane', 'dawn', 'deer', 'dove', 'duck', 'dune',
  'eagle', 'elm', 'ember', 'falcon', 'fern', 'finch', 'flint', 'fog',
  'forest', 'fox', 'frost', 'garden', 'glass', 'gold', 'goose', 'grand',
  'grass', 'green', 'hawk', 'hazel', 'heron', 'honey', 'ivy', 'jade',
  'lake', 'lark', 'leaf', 'lemon', 'lily', 'lime', 'maple', 'mist',
  'moon', 'moss', 'north', 'oak', 'olive', 'otter', 'owl', 'palm',
  'pebble', 'pine', 'plum', 'puffin', 'rain', 'raven', 'reed', 'river',
  'robin', 'rose', 'ruby', 'sand', 'seal', 'shell', 'silver', 'sky',
  'snow', 'south', 'spring', 'star', 'stone', 'summer', 'sun', 'swan',
  'swift', 'tern', 'turtle', 'violet', 'west', 'whale', 'willow', 'wind',
  'winter', 'wolf', 'wren',
] as const

export const PORT_NAME_TAILS = [
  'bay', 'beach', 'bridge', 'cliff', 'coast', 'cove', 'dale', 'field',
  'ford', 'gate', 'grove', 'haven', 'hill', 'light', 'meadow', 'moor',
  'park', 'point', 'pool', 'port', 'quay', 'ridge', 'rock', 'shore',
  'side', 'sound', 'vale', 'valley', 'view', 'well', 'wood',
] as const

/** A founded port's name, made of a random head and tail. */
export function generatePortName(random: RandomIndex = cryptoRandomIndex): string {
  return `${PORT_NAME_HEADS[random(PORT_NAME_HEADS.length)]}${PORT_NAME_TAILS[random(PORT_NAME_TAILS.length)]}`
}

/**
 * Another name than `current`, and none of `taken`, for a reroll. `taken`
 * holds the names the founder knows to be taken, such as every port on the
 * chart; the server has the last word.
 */
export function rerollPortName(current: string, taken: ReadonlySet<string> = new Set(), random: RandomIndex = cryptoRandomIndex): string {
  // Every name taken but the current one cannot happen while the harbour
  // office holds at most 200 ports and a month's retired names out of 3,069,
  // but a reroll must end.
  for (let attempt = 0; attempt < 1000; attempt++) {
    const name = generatePortName(random)
    if (name !== current && !taken.has(name))
      return name
  }
  return current
}

const HEADS = new Set<string>(PORT_NAME_HEADS)

/** Whether `value` is a name the lists make: a head followed by a tail, exactly as they spell them. */
export function isPortName(value: unknown): value is string {
  if (typeof value !== 'string')
    return false
  return PORT_NAME_TAILS.some(tail => value.endsWith(tail) && HEADS.has(value.slice(0, -tail.length)))
}

/** How a port's name is shown: `mistmoor` is Mistmoor. */
export function displayPortName(slug: string): string {
  return slug.charAt(0).toUpperCase() + slug.slice(1)
}
