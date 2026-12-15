import type { DockingRefusal, DockingRefusalNotice, FoundingTicketRefusal } from '../types/captains'

/** The path of the page that tells a captain why `/dock` turned their ticket away. */
export const TURNED_AWAY_PATH = '/turned-away'

/** The status the page of each refusal answers with. */
export const DOCKING_REFUSAL_STATUS: Record<DockingRefusal, number> = {
  'invalid': 400,
  'elsewhere': 403,
  'expired': 410,
  'used': 409,
  'no-captain': 410,
  'closed': 503,
}

/** Refusals whose ticket was signed by this server, so the port it names is told back. */
const NAMES_ITS_PORT = new Set<DockingRefusal>(['elsewhere', 'expired'])

/** A port id as the sea writes it, so nothing else is put on the page. */
const PORT_ID = /^[a-z][a-z0-9-]{0,62}$/

function isRefusal(value: unknown): value is DockingRefusal {
  return typeof value === 'string' && Object.hasOwn(DOCKING_REFUSAL_STATUS, value)
}

/** Whether a refusal of a docking ticket can befall a founding ticket too. */
function isFoundingRefusal(value: DockingRefusal): value is FoundingTicketRefusal {
  return value !== 'no-captain'
}

/**
 * Where `/dock` and `/harbour-master` send the browser for a ticket they
 * turned away: the page that says why, with the reason and the port a
 * docking ticket came from in its query, or `kind=founding` for a founding
 * ticket, and never the ticket.
 */
export function turnedAwayPath(notice: DockingRefusalNotice): string {
  const query = new URLSearchParams({ reason: notice.docking })
  if (notice.founding)
    query.set('kind', 'founding')
  else if (notice.from && NAMES_ITS_PORT.has(notice.docking))
    query.set('from', notice.from)
  return `${TURNED_AWAY_PATH}?${query}`
}

/**
 * The refusal in the query of the page that tells it, or `null` when the
 * query names none. Anyone can write the query, so it only selects one of the
 * page's own texts, and a port the page then looks up among the sea's ports.
 */
export function readTurnedAway(query: Record<string, unknown>): DockingRefusalNotice | null {
  const { reason, from, kind } = query
  if (!isRefusal(reason))
    return null
  if (kind === 'founding')
    return isFoundingRefusal(reason) ? { docking: reason, founding: true } : null
  return typeof from === 'string' && PORT_ID.test(from) && NAMES_ITS_PORT.has(reason)
    ? { docking: reason, from }
    : { docking: reason }
}
