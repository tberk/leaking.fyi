import type { RandomIndex } from './captain-names'
import { cryptoRandomIndex } from './captain-names'

/**
 * The names of founded ports: a head and a tail from these lists, such as
 * `mistholm`, in the style of the seeded ports (`saltwick`, `gullhaven`). A
 * name is offered to the founder and can be rerolled, never typed, so nothing
 * a stranger writes becomes a host or is shown. The name is the port's id and
 * the first label of its host, so every word is lower case letters only.
 */
export const PORT_NAME_HEADS = [
  'amber', 'ash', 'brack', 'brine', 'cliff', 'cod', 'crab', 'drift',
  'dune', 'eel', 'fern', 'fog', 'gale', 'gorse', 'gull', 'heron',
  'kelp', 'marsh', 'mist', 'moss', 'oyster', 'pebble', 'reed', 'rook',
  'salt', 'seal', 'shingle', 'skerry', 'spray', 'storm', 'tern', 'wrack',
] as const

export const PORT_NAME_TAILS = [
  'by', 'combe', 'cove', 'ford', 'gate', 'haven', 'holm', 'hythe',
  'mouth', 'ness', 'port', 'sey', 'stead', 'stow', 'well', 'wick',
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
  // office founds at most 200 ports from 512 names, but a reroll must end.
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
export function displayPortName(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1)
}
