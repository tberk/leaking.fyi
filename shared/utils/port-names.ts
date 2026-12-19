import type { RandomIndex } from './captain-names'
import { cryptoRandomIndex } from './captain-names'

/**
 * The names of founded ports: a head and a tail from these lists, such as
 * `mistholm`, in the style of the seeded ports (`saltwick`, `gullhaven`). A
 * name is offered to the founder and can be rerolled, never typed, so nothing
 * a stranger writes becomes a host or is shown. The name is the slug used for
 * the first label of its host, so every word is lower case letters only.
 *
 * The lists make 3,072 names, each one way only. A name of a port that is
 * gone rests for 30 days before it is founded again (`RETIRED_NAME_REST_MS`),
 * so the office runs out only if thousands of ports come and go in a month.
 */
export const PORT_NAME_HEADS = [
  'alder', 'amber', 'ash', 'auk', 'birch', 'brack', 'bracken', 'bream',
  'brine', 'brook', 'chalk', 'clam', 'cliff', 'cod', 'coral', 'crab',
  'curlew', 'drift', 'dulse', 'dune', 'eel', 'eider', 'elder', 'fern',
  'flint', 'fog', 'gale', 'gannet', 'gorse', 'gull', 'hazel', 'heron',
  'kelp', 'lark', 'limpet', 'mallow', 'marsh', 'mist', 'moss', 'otter',
  'oyster', 'pebble', 'petrel', 'plover', 'puffin', 'raven', 'reed', 'rook',
  'salt', 'sand', 'seal', 'shingle', 'skerry', 'skua', 'sloe', 'sorrel',
  'sprat', 'spray', 'storm', 'swan', 'tern', 'whelk', 'wrack', 'wren',
] as const

export const PORT_NAME_TAILS = [
  'bay', 'bourne', 'bridge', 'burgh', 'bury', 'by', 'cliff', 'combe',
  'cove', 'dale', 'den', 'field', 'firth', 'fleet', 'ford', 'garth',
  'gate', 'ham', 'haven', 'head', 'hill', 'holm', 'hurst', 'hythe',
  'ley', 'low', 'mere', 'moor', 'mouth', 'ness', 'port', 'quay',
  'reach', 'rock', 'sey', 'side', 'sound', 'stack', 'stead', 'stow',
  'strand', 'thorpe', 'ton', 'vale', 'well', 'wick', 'wold', 'worth',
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
  // office holds at most 200 ports and a month's retired names out of 3,072,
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

/** How a port's name is shown: `mistholm` is Mistholm. */
export function displayPortName(slug: string): string {
  return slug.charAt(0).toUpperCase() + slug.slice(1)
}
