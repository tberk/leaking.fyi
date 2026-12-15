import type { HarbourOfficeStatus } from '../../shared/types/harbour-office'
import { FOUNDED_PORTS_LIMIT } from '../../shared/utils/harbour-office'

/**
 * Whether `NUXT_HARBOUR_OFFICE_CLOSED` closes the harbour office, or the sea
 * has no secret to sign founding tickets with. Nitro reads `true` and `1`
 * from the environment as a boolean and a number.
 */
export function isHarbourOfficeClosed(): boolean {
  const closed: unknown = useRuntimeConfig().harbourOfficeClosed
  return closed === true || closed === 1 || closed === 'true' || closed === '1' || !useFoundingTicketKey()
}

/**
 * Whether the harbour office founds ports, how many it has founded, and the
 * names of ports that are gone and still rest, which the office does not
 * offer yet.
 */
export function harbourOfficeStatus(): HarbourOfficeStatus {
  const db = useDatabase()
  const founded = countFoundedPorts(db)
  const closed = isHarbourOfficeClosed() ? 'closed' : founded >= FOUNDED_PORTS_LIMIT ? 'full' : null
  return { closed, founded, limit: FOUNDED_PORTS_LIMIT, retired: listRetiredPortNames(db, new Date()) }
}
