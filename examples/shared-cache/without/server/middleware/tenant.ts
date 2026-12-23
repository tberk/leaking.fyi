export default defineEventHandler((event) => {
  const { hostname } = getRequestURL(event)
  event.context.tenantId = hostname.endsWith('.localhost')
    ? hostname.slice(0, -'.localhost'.length)
    : null
})
