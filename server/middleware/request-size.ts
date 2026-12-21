/**
 * All writes are small, fixed-choice messages. Require a bounded body before
 * h3 buffers it. The proxy also caps streamed requests before forwarding.
 */
export default defineEventHandler((event) => {
  if (event.method !== 'POST' && event.method !== 'PATCH' && event.method !== 'PUT' && event.method !== 'DELETE')
    return

  if (getRequestHeader(event, 'transfer-encoding'))
    throw createError({ status: 411, statusText: 'Content-Length required' })
  if (Number(getRequestHeader(event, 'content-length')) > 8192)
    throw createError({ status: 413, statusText: 'Request body too large' })
})
