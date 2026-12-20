/** Require an explicit, acceptable HTML representation on these document routes. */
function acceptsHtml(accept = '') {
  return accept.split(',').some((range) => {
    const [type, ...parameters] = range.toLowerCase().split(';').map(part => part.trim())
    const quality = parameters.find(part => /^q\s*=/.test(part))
    return type === 'text/html' && (!quality || Number(quality.split('=')[1]) > 0)
  })
}

export default defineEventHandler(async (event) => {
  const tenancy = getTenancy(event)
  if (!tenancy)
    return
  const { pathname, searchParams } = getRequestURL(event)
  if (tenancy.state === 'unknown') {
    // Nuxt renders HTML errors with a second request. Set no-store on
    // that response too, as it supplies the final headers.
    setResponseHeader(event, 'cache-control', 'no-store')
    if (pathname === '/__nuxt_error')
      return
    if (event.method === 'GET' && acceptsHtml(getRequestHeader(event, 'accept')) && !searchParams.has('ticket'))
      throw createError({ status: 404 })
    return new Response('Not Found', { status: 404 })
  }

  // Nuxt serializes the full request path in the document. No query (including
  // a misplaced ticket) belongs in a public tide observation.
  if (/^\/tides(?:\/_payload\.json)?\/?$/.test(pathname) && searchParams.size) {
    setResponseHeader(event, 'cache-control', 'no-store')
    setResponseHeader(event, 'referrer-policy', 'no-referrer')
    return sendRedirect(event, pathname, 302)
  }

  const legacy = tenancy.state === 'apex' && /^\/calmcove(?:\/|$)/.test(pathname)
  const alias = tenancy.state === 'tenant' && tenancy.tenantId === 'farisle' && tenancy.isPrimary === false
  if (!legacy && !alias)
    return

  const requested = legacy ? pathname.slice('/calmcove'.length) || '/' : pathname
  const path = requested === '/market/' ? '/market' : requested
  if (!legacy && path !== '/' && path !== '/market')
    return

  setResponseHeader(event, 'cache-control', 'no-store')
  appendResponseHeader(event, 'vary', 'Accept')
  if (legacy) {
    // Retire the old path-scoped session on either apex.
    const secure = !isLoopbackHost(tenancy.host)
    deleteCookie(event, secure ? '__Secure-captain' : 'captain', { path: '/calmcove', secure, httpOnly: true })
  }
  const document = ['GET', 'HEAD'].includes(event.method) && acceptsHtml(getRequestHeader(event, 'accept'))
  if (!document || searchParams.has('ticket') || (path !== '/' && path !== '/market')) {
    if (legacy)
      return new Response('Not Found', { status: 404 })
    return
  }

  const url = legacy ? getTenantUrl('calmcove', { event, path }) : await getVerifiedPrimaryUrl(event, { path })
  if (url)
    return sendRedirect(event, url, 302)
  if (legacy)
    throw createError({ status: 503 })
})
