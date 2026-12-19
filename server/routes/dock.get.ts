import type { H3Event } from 'h3'
import type { DockingRefusal } from '../../shared/types/captains'
import { utcDay } from '../../shared/utils/captains'
import { turnedAwayPath } from '../../shared/utils/docking'

/**
 * Sends the browser on to the page that says why the ticket was turned away.
 * A redirect, not an error: Nuxt's error page holds the full address of the
 * request, and this one holds the ticket.
 */
function refuse(event: H3Event, reason: DockingRefusal, from?: string) {
  return sendRedirect(event, turnedAwayPath(from ? { docking: reason, from } : { docking: reason }), 303)
}

/**
 * Docks a ship with a ticket from the port it left: checks the ticket, moves
 * the ship here, charges this port's harbour fee, sets this host's session
 * cookie for the captain, and sends the browser on to the quay.
 *
 * The ticket is in the address, so every answer is a redirect to an address
 * without it, and the route rule of `/dock` keeps the referrer and caches out.
 */
export default defineEventHandler((event) => {
  const { place, port } = requirePortHost(event)

  const { ticket } = getQuery(event)
  if (typeof ticket !== 'string' || !ticket)
    return refuse(event, 'invalid')
  const key = useTicketKey()
  if (!key)
    return refuse(event, 'closed')

  const now = new Date()
  const check = verifyTicket(ticket, key, { host: place, port, now })
  if (!check.ok)
    return refuse(event, check.reason, check.reason === 'invalid' ? undefined : check.claims.from)

  const { claims } = check
  const result = dockShip(useDatabase(), {
    captain: claims.captain,
    ticket: claims.id,
    from: claims.from,
    to: port,
    // Doubled while a storm is over the port.
    fee: harbourFeeOn(requireTenant(event).harbourFee, port, seaEventOn(utcDay(now))),
    now,
  })
  if (!result.ok)
    return refuse(event, result.reason)

  startCaptainSession(event, claims.captain)
  return sendRedirect(event, '/', 303)
})
