/**
 * Removes the captain signed on at this host, and the host's session cookie.
 * The captain is gone for good: their cookies on other hosts point at nobody.
 */
export default defineEventHandler((event) => {
  assertSameOrigin(event)
  const session = getSessionCaptain(event)
  if (!session)
    throw createError({ status: 404, statusText: 'No captain is signed on at this host' })

  deleteCaptain(useDatabase(), session.row.id)
  clearCaptainSession(event)
  return sendNoContent(event)
})
