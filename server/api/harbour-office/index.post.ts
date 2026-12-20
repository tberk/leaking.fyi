import type { FoundingRefusal, FoundingResponse } from '../../../shared/types/harbour-office'
import { readFounding } from '../../../shared/utils/harbour-office'

const REFUSALS: Record<FoundingRefusal, { status: number, statusText: string }> = {
  'closed': { status: 503, statusText: 'The harbour office is closed' },
  'full': { status: 409, statusText: 'The sea holds as many founded ports as it may' },
  'name-taken': { status: 409, statusText: 'A port of that name exists' },
  'spot-taken': { status: 409, statusText: 'That spot on the chart is taken' },
  'too-many': { status: 429, statusText: 'Too many ports founded from this address' },
}

function refuse(reason: FoundingRefusal): never {
  throw createError({ ...REFUSALS[reason], data: { reason } })
}

/**
 * Founds a port, on the apex only: inserts it, drops the lookup resolver's
 * cached answer for its host, so the next request there finds it, and hands
 * the founder a ticket to the new host's `/harbour-master`, which makes them
 * its harbour master. Every field is a pick from the office's lists. Each
 * address founds 3 ports an hour at most, and the sea holds 200 at once.
 */
export default defineEventHandler(async (event): Promise<FoundingResponse> => {
  assertSameOrigin(event)
  const key = useFoundingTicketKey()
  if (!key || isHarbourOfficeClosed())
    refuse('closed')
  // A validator's `null` would let the body through unchecked: `false` refuses it.
  const request = await readValidatedBody(event, body => readFounding(body) ?? false)
  const now = new Date()
  const { seaRoot } = useAppConfig()
  const result = foundPort(useDatabase(), {
    request,
    seeded: seededSpots(),
    now,
    destination: row => getTenantUrl(foundedTenantAt(row, seaRoot), { event, path: '/harbour-master' }),
    allow: () => takeFounding(event),
  })
  if (!result.ok)
    refuse(result.reason)

  const port = toFoundedTenant(result.row)
  const url = new URL(result.url)
  const expiresAt = Math.floor(now.getTime() / 1000) + FOUNDING_TICKET_LIFETIME
  const ticket = signFoundingTicket({ id: result.ticket, port: port.id, host: url.hostname, expiresAt }, key)
  // Misses have no tenant ID.
  await invalidateTenantLookup({ host: url.hostname })
  url.searchParams.set('ticket', ticket)

  setResponseStatus(event, 201)
  return { port: { id: port.id, public: port.public }, url: url.href, expiresAt: new Date(expiresAt * 1000).toISOString() }
})
