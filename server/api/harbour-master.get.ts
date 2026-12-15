import type { HarbourMasterResponse } from '../../shared/types/harbour-office'

/**
 * Whether this browser holds the harbour master's cookie of this port's host.
 * The quay is cached per host, not per cookie, so it asks in the browser. A
 * cookie is issued again while its holder keeps coming back.
 */
export default defineEventHandler((event): HarbourMasterResponse => {
  const claims = readHarbourMasterSession(event)
  if (!claims)
    return { harbourMaster: false }
  if (Date.now() / 1000 - claims.issuedAt >= SESSION_REFRESH_AGE)
    startHarbourMasterSession(event)
  return { harbourMaster: true }
})
