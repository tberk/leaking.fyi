/**
 * Opens and checks the database when the server starts,
 * rather than on the first request, and closes it when the server stops.
 */
export default defineNitroPlugin((nitroApp) => {
  try {
    useDatabase()
  }
  catch (error) {
    // Keep serving /healthz so the operator can detect a failed start.
    console.error('[leaking.fyi] The database could not be opened:', error)
  }
  nitroApp.hooks.hook('close', closeDatabase)
})
