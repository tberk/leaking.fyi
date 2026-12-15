import { useServerHooks } from 'nuxt/server'

/**
 * Counts the requests of unknown hosts for the operator host: the module
 * answers them with a 404 before the app's middleware runs, so only the hook
 * sees them. `server/middleware/lookup-stats.ts` counts every other request.
 */
export default defineNitroPlugin(() => {
  useServerHooks().hook('tenancy:unknown', ({ event, tenancy }) => {
    countLookupOnce(event, tenancy)
  })
})
