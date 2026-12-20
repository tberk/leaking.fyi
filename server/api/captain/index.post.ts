import type { CaptainResponse } from '../../../shared/types/captains'
import { isCaptainName } from '../../../shared/utils/captain-names'

/** The body of a sign-on: a name from the word lists, and nothing else. */
function readSignOn(body: unknown): { name: string } | false {
  const name = body && typeof body === 'object' ? (body as { name?: unknown }).name : undefined
  return isCaptainName(name) ? { name } : false
}

/**
 * Signs a captain on at this port: the captain starts docked here, and this
 * host's session cookie is set. The name must be one of the names the word
 * lists make, so nothing a visitor types is ever stored. Each address signs
 * on 10 captains an hour at most.
 */
export default defineEventHandler(async (event): Promise<CaptainResponse> => {
  assertSameOrigin(event)
  const port = requireTenant(event)
  const { name } = await readValidatedBody(event, readSignOn)

  if (!useSessionKey())
    throw createError({ status: 503, statusText: 'Captains cannot sign on at the moment' })
  if (getSessionCaptain(event))
    throw createError({ status: 409, statusText: 'A captain is already signed on at this port' })
  // The port may have closed while the request body was arriving.
  if (port.public.founded && !findFoundedPort(useDatabase(), port.id))
    throw createError({ status: 404 })
  limitSignOns(event)

  const row = createCaptain(useDatabase(), { name, port: port.id, now: new Date() })
  startCaptainSession(event, row.id)
  setResponseStatus(event, 201)
  return { captain: toCaptain(row) }
})
