declare module '#migrations' {
  import type { MigrationMeta } from 'drizzle-orm/migrator'

  /** The committed migrations, read when the server is built (see `nuxt.config.ts`). */
  const migrations: MigrationMeta[]
  export default migrations
}
