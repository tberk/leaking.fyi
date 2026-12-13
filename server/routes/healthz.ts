import { sql } from 'drizzle-orm'

/**
 * Coolify's health check. It answers once the database is open and migrated,
 * so a deploy whose database cannot be opened never goes live.
 */
export default defineEventHandler((event) => {
  try {
    useDatabase().run(sql`select 1`)
  }
  catch {
    setResponseStatus(event, 503)
    return 'database unavailable'
  }
  return 'ok'
})
