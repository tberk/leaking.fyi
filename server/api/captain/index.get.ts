import type { CaptainResponse } from '../../../shared/types/captains'

/**
 * The captain signed on at this host, or `null`. Read only from this host's
 * own session cookie, so another port's host never shows the captain.
 */
export default defineEventHandler((event): CaptainResponse => {
  const session = getSessionCaptain(event)
  if (!session)
    return { captain: null }

  const now = new Date()
  touchCaptain(useDatabase(), session.row.id, now)
  // A cookie lives as long as a captain may idle, so it is issued again while
  // the captain keeps coming back.
  if (now.getTime() / 1000 - session.issuedAt >= SESSION_REFRESH_AGE)
    startCaptainSession(event, session.row.id)
  return { captain: toCaptain(session.row) }
})
