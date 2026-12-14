import type { DockingErrorData, DockingRefusal } from '../../shared/types/captains'
import { utcDay } from '../../shared/utils/captains'

const REFUSALS: Record<DockingRefusal, { status: number, statusText: string }> = {
  'invalid': { status: 400, statusText: 'The docking ticket is not valid' },
  'elsewhere': { status: 403, statusText: 'The docking ticket is for another port' },
  'expired': { status: 410, statusText: 'The docking ticket has expired' },
  'used': { status: 409, statusText: 'The docking ticket was used already' },
  'no-captain': { status: 410, statusText: 'The captain has left the sea' },
}

/** Answers a ticket that cannot dock, with what the error page needs to say why. */
function refuse(reason: DockingRefusal, from?: string): never {
  const data: DockingErrorData = from ? { docking: reason, from } : { docking: reason }
  throw createError({ ...REFUSALS[reason], data })
}

/**
 * Docks a ship with a ticket from the port it left: checks the ticket, moves
 * the ship here, charges this port's harbour fee, sets this host's session
 * cookie for the captain, and sends the browser on to the quay.
 *
 * The ticket is in the address, so no response of this route names a
 * referrer, and none is kept by a cache.
 */
export default defineEventHandler((event) => {
  setResponseHeaders(event, { 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' })
  const { host, port } = requirePortHost(event)

  const { ticket } = getQuery(event)
  if (typeof ticket !== 'string' || !ticket)
    refuse('invalid')
  const key = useTicketKey()
  if (!key)
    throw createError({ status: 503, statusText: 'Ships cannot dock at the moment' })

  const now = new Date()
  const check = verifyTicket(ticket, key, { host, now })
  if (!check.ok)
    refuse(check.reason, check.reason === 'invalid' ? undefined : check.claims.from)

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
    refuse(result.reason)

  startCaptainSession(event, claims.captain)
  return sendRedirect(event, '/', 303)
})
