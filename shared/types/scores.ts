/** A captain's place on the captains' table: their generated name, and nothing else of them. */
export interface TableEntry {
  /** 1 for the first: ties go to whoever reached the coins first, so no two share a place. */
  rank: number
  name: string
  coins: number
  /** When the captain reached those coins. */
  at: string
}

/** The captains' table of one UTC day. */
export interface CaptainsTable {
  day: string
  /** The top of the table, at most `TABLE_SIZE` captains. */
  entries: TableEntry[]
  /** How many captains sailed or traded that day, the table's top included. */
  captains: number
}

/** What `/api/captains` answers: today's standings, and yesterday's final table. */
export interface CaptainsResponse {
  today: CaptainsTable
  yesterday: CaptainsTable
}
