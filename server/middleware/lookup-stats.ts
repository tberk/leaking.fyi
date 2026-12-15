/**
 * Counts the requests whose host the lookup resolver's cache was asked about,
 * for the operator host. The module's middleware runs first and has resolved
 * the host. A request outside its route's scope still passes here before it
 * gets its 404; an unknown host gets its 404 in the module's middleware, so
 * `server/plugins/lookup-stats.ts` counts it from the `tenancy:unknown` hook.
 */
export default defineEventHandler((event) => {
  countLookupOnce(event, getTenancy(event))
})
