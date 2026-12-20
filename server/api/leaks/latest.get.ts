/** Only the stored result for this request's host and durable tenant ID. */
export default defineEventHandler((event) => {
  const tenancy = getTenancy(event)
  if (!tenancy?.host || tenancy.state === 'unknown')
    throw createError({ status: 404 })
  return latestHostResult(tenancy.host, tenancy.tenantId)
})
