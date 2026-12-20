import type { HarbourMasterResponse } from '../../shared/types/harbour-office'

/**
 * Whether this browser holds the harbour master's cookie of this port's host.
 * The public quay asks in the browser to keep credentials out of its HTML.
 * Returning harbour masters get a fresh cookie when the session needs it.
 */
export default defineEventHandler((event): HarbourMasterResponse => {
  const session = readHarbourMasterSession(event)
  if (!session)
    return { harbourMaster: false }
  if (Date.now() / 1000 - session.claims.issuedAt >= SESSION_REFRESH_AGE)
    startHarbourMasterSession(event)
  return { harbourMaster: true }
})
