/**
 * Captains' names: one word from each list, such as "Briny Cormorant". A name
 * is offered to a captain and can be rerolled, never typed, so nothing a
 * stranger writes is stored or shown. The server accepts a name only when it
 * is made of these words.
 */
export const NAME_ADJECTIVES = [
  'Amber', 'Ashen', 'Blustery', 'Bold', 'Brackish', 'Brave', 'Briny', 'Bronze',
  'Calm', 'Copper', 'Coral', 'Crimson', 'Dauntless', 'Drifting', 'Dusky', 'Eager',
  'Foggy', 'Gallant', 'Gilded', 'Gusty', 'Hardy', 'Hazy', 'Honest', 'Iron',
  'Jolly', 'Keen', 'Lucky', 'Merry', 'Misty', 'Mossy', 'Nimble', 'Patient',
  'Pearly', 'Plucky', 'Quiet', 'Ragged', 'Restless', 'Rusty', 'Salty', 'Sandy',
  'Scarlet', 'Silver', 'Sleepy', 'Sober', 'Speckled', 'Steady', 'Stormy', 'Stout',
  'Sunburnt', 'Swift', 'Tarry', 'Tawny', 'Thrifty', 'Tidy', 'Velvet', 'Wandering',
  'Wary', 'Weathered', 'Windward', 'Wily', 'Winsome', 'Wise', 'Woolly', 'Young',
] as const

export const NAME_NOUNS = [
  'Albatross', 'Anchor', 'Barnacle', 'Beacon', 'Bosun', 'Breaker', 'Buoy', 'Capstan',
  'Compass', 'Cormorant', 'Crab', 'Current', 'Cutter', 'Dolphin', 'Drifter', 'Eel',
  'Ferry', 'Fulmar', 'Gale', 'Gannet', 'Grebe', 'Gull', 'Halyard', 'Harbour',
  'Heron', 'Herring', 'Hull', 'Kelp', 'Keel', 'Kittiwake', 'Lantern', 'Lobster',
  'Mackerel', 'Mariner', 'Mast', 'Narwhal', 'Oar', 'Otter', 'Oyster', 'Pelican',
  'Petrel', 'Pilot', 'Plover', 'Puffin', 'Reef', 'Rudder', 'Sail', 'Sandpiper',
  'Seal', 'Shanty', 'Skipper', 'Sloop', 'Sprat', 'Squall', 'Starfish', 'Stern',
  'Swell', 'Tern', 'Tide', 'Trawler', 'Turbot', 'Walrus', 'Whelk', 'Wake',
] as const

/** A random whole number from 0 up to, but not including, `max`. */
export type RandomIndex = (max: number) => number

/**
 * A uniformly random index from the platform's cryptographic source, in the
 * browser and on the server alike. Values past the last whole multiple of
 * `max` are drawn again, so no index is likelier than another.
 */
export function cryptoRandomIndex(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max
  const buffer = new Uint32Array(1)
  let value: number
  do {
    globalThis.crypto.getRandomValues(buffer)
    value = buffer[0]!
  } while (value >= limit)
  return value % max
}

/** A captain's name, made of a random word from each list. */
export function generateCaptainName(random: RandomIndex = cryptoRandomIndex): string {
  return `${NAME_ADJECTIVES[random(NAME_ADJECTIVES.length)]} ${NAME_NOUNS[random(NAME_NOUNS.length)]}`
}

/** Another name than `current`, for a reroll. */
export function rerollCaptainName(current: string, random: RandomIndex = cryptoRandomIndex): string {
  let name: string
  do
    name = generateCaptainName(random)
  while (name === current)
  return name
}

const ADJECTIVES = new Set<string>(NAME_ADJECTIVES)
const NOUNS = new Set<string>(NAME_NOUNS)

/** Whether `value` is a name from the word lists, exactly as they spell it. */
export function isCaptainName(value: unknown): value is string {
  if (typeof value !== 'string')
    return false
  const words = value.split(' ')
  return words.length === 2 && ADJECTIVES.has(words[0]!) && NOUNS.has(words[1]!)
}
