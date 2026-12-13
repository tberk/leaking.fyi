import type { GoodId } from '../utils/goods'

/** Units of each good in a ship's hold. A good that is not carried is left out. */
export type Hold = Partial<Record<GoodId, number>>

/** What a captain is shown of themselves, on the host they signed on at. */
export interface Captain {
  name: string
  coins: number
  hold: Hold
  /** How many units the hold takes in all. */
  holdSize: number
  /** The port the ship is docked at. */
  port: string | null
  /** The UTC day, as `YYYY-MM-DD`, that the coins and the hold belong to. */
  day: string
}

/** What `/api/captain` answers: the captain signed on at this host, if any. */
export interface CaptainResponse {
  captain: Captain | null
}
