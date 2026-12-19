import type { VoyageResponse } from '../../shared/types/captains'
import { utcDay } from '../../shared/utils/captains'

/** The body of "Set sail": the id of the port to sail to, and nothing else. */
function readVoyage(body: unknown): { to: string } | false {
  const to = body && typeof body === 'object' ? (body as { to?: unknown }).to : undefined
  return typeof to === 'string' && to ? { to } : false
}

/**
 * "Set sail": issues a docking ticket for the ship docked at this port, bound
 * for another port's host. The voyage counts now, and the ship is at sea from
 * now on. A ship already at sea from here gets a new ticket for the same
 * voyage, which counts no other.
 *
 * The answer is the destination's `/dock` with the ticket in its query, for
 * the browser to open: the destination swaps the ticket for its own session
 * cookie. No cookie of this host goes with it.
 */
export default defineEventHandler(async (event): Promise<VoyageResponse> => {
  assertSameOrigin(event)
  const { port: from } = requirePortHost(event)
  const { to } = await readValidatedBody(event, readVoyage)

  const key = useTicketKey()
  if (!key)
    throw createError({ status: 503, statusText: 'Ships cannot sail at the moment' })
  if (to === from)
    throw createError({ status: 400, statusText: 'A ship cannot sail to the port it is in' })
  const rootDomain = rootDomainOf(getTenancy(event))
  if (!rootDomain)
    throw createError({ status: 404 })

  // Resolve the current destination by ID after reading the body. A chart
  // open since the last founding must never send a ship to the next owner.
  const destination = voyageDestination(to, rootDomain)
  if (!destination)
    throw createError({ status: 400, statusText: 'There is no such destination' })
  const { slug } = destination.public
  const host = portPlace(slug, rootDomain)
  const url = new URL(`${portBase(getRequestURL(event), slug, rootDomain)}/dock`)

  const now = new Date()
  const session = getSessionCaptain(event, now)
  if (!session)
    throw createError({ status: 401, statusText: 'No captain is signed on at this host' })
  limitTickets(event, session.row.id)
  // A blockaded port takes no ships today. A ship already under way there
  // still gets its ticket reissued, or it would stay at sea.
  if (session.row.port !== null && isBlockaded(to, seaEventOn(utcDay(now))))
    throw createError({ status: 423, statusText: 'The port is blockaded today' })

  const result = setSail(useDatabase(), { captain: session.row.id, from, to, now })
  if (!result.ok) {
    switch (result.reason) {
      case 'no-captain':
        throw createError({ status: 401, statusText: 'No captain is signed on at this host' })
      case 'elsewhere':
        throw createError({ status: 409, statusText: 'The ship lies at another port' })
      case 'at-sea':
        throw createError({ status: 409, statusText: 'The ship is at sea on another voyage' })
      case 'no-voyages':
        throw createError({ status: 403, statusText: 'No voyages are left today' })
    }
  }

  const expiresAt = Math.floor(now.getTime() / 1000) + TICKET_LIFETIME
  const ticket = signTicket({ id: result.ticket, captain: session.row.id, from, to, host, expiresAt }, key)
  url.searchParams.set('ticket', ticket)

  setResponseStatus(event, 201)
  return { url: url.href, expiresAt: new Date(expiresAt * 1000).toISOString() }
})
