/**
 * Opens the database and applies pending migrations when the server starts,
 * rather than on the first request, and closes it when the server stops.
 */
export default defineNitroPlugin((nitroApp) => {
  try {
    useDatabase()
  }
  catch (error) {
    // The health check fails too, so a deploy with a broken migration never
    // takes over from the one before it.
    console.error('[leaking.fyi] The database could not be opened:', error)
  }
  nitroApp.hooks.hook('close', closeDatabase)
})
