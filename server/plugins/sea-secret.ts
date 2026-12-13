/**
 * Says when the server starts, rather than at the first sign-on, that
 * `NUXT_SEA_SECRET` is missing. The server still starts: the chart, the quays
 * and the leak report work without it, and the report shows the failure.
 */
export default defineNitroPlugin(() => {
  useSeaKey('captain-session')
})
