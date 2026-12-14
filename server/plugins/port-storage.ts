import { databaseDriver } from '../database/storage'

/**
 * Keeps the ports' tenant storage in the sea's database: `market`, where each
 * port keeps the day's stock, and `tavern`, where it keeps the day's rumour.
 * `useTenantStorage(event, 'market')` is Nitro's `market:<port>`, so these
 * mounts hold every port's keys, each under its own port. In the image the
 * database is on the persistent volume, so a restart or a deploy keeps the
 * day's stock and rumours; with `NUXT_DATABASE_PATH=:memory:` they last as
 * long as the server, like the rest of the database.
 */
export default defineNitroPlugin(() => {
  for (const base of ['market', 'tavern'])
    useStorage().mount(base, databaseDriver({ base, database: useDatabase }))
})
