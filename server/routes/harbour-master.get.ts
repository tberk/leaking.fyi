import type { H3Event } from 'h3'
import type { FoundingTicketRefusal } from '../../shared/types/captains'
import { turnedAwayPath } from '../../shared/utils/docking'

/**
 * Sends the browser on to the page that says why the founding ticket was
 * turned away, at an address without the ticket, as `/dock` does.
 */
function refuse(event: H3Event, reason: FoundingTicketRefusal) {
  return sendRedirect(event, turnedAwayPath({ docking: reason, founding: true }), 303)
}

/**
 * Where the founder of a port takes office: swaps the founding ticket from
 * the harbour office for this host's harbour master's cookie, and sends the
 * browser on to the quay. The ticket is used once, and only on the host of
 * the port it founded.
 *
 * The ticket is in the address, so every answer is a redirect to an address
 * without it, and the route rule keeps the referrer and caches out.
 */
export default defineEventHandler((event) => {
  const { place, port } = requirePortHost(event)

  const { ticket } = getQuery(event)
  if (typeof ticket !== 'string' || !ticket)
    return refuse(event, 'invalid')
  const key = useFoundingTicketKey()
  if (!key || !useHarbourMasterKey())
    return refuse(event, 'closed')

  const check = verifyFoundingTicket(ticket, key, { host: place, port, now: new Date() })
  if (!check.ok)
    return refuse(event, check.reason)
  if (!takeFoundingTicket(useDatabase(), port, check.claims.id))
    return refuse(event, 'used')

  startHarbourMasterSession(event)
  return sendRedirect(event, '/', 303)
})
