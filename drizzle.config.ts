import { defineConfig } from 'drizzle-kit'

// `pnpm db:generate` writes a migration for each change to the schema. The
// server applies them when it starts.
export default defineConfig({
  dialect: 'sqlite',
  schema: './server/database/schema.ts',
  out: './server/database/migrations',
})
