/**
 * Sends a port's pages home when they are requested elsewhere: a seeded port
 * named in the path of the root domain, such as `leaking.fyi/saltwick`, to
 * its own host, and the port in the capital's bay on its subdomain or on
 * `www` to the bay, `leaking.fyi/calmcove` (see `strayPortBase`). Every other
 * request there, such as an API call, is refused with a 404, so no captain is
 * ever served away from the port's home, where its cookie is scoped.
 *
 * Pages are a `GET` or `HEAD` that accepts HTML, as for the module's
 * `redirectToPrimaryHost`, which leaves tenants in the path alone.
 */
export default defineEventHandler((event) => {
  // Nitro reads this variant after middleware. Never trust a client value.
  const port = getTenant(event)
  event.node.req.headers['x-port-id'] = port?.public.founded ? port.id : ''

  const tenancy = getTenancy(event)
  if (tenancy?.state !== 'tenant' || event.path.startsWith('/__nuxt_error'))
    return
  const base = strayPortBase(tenancy, getRequestURL(event))
  if (!base)
    return

  appendResponseHeader(event, 'vary', 'accept')
  const page = (event.method === 'GET' || event.method === 'HEAD') && !!getRequestHeader(event, 'accept')?.includes('text/html')
  if (page)
    // The path the app sees, below the prefix it was requested at, and its query.
    return sendRedirect(event, `${base}${event.path}`, 302)
  throw createError({ status: 404, statusText: 'This port lies elsewhere' })
})
