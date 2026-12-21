import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { seededPorts } from './server/data/sea'
import { FARISLE_DOMAIN, OPERATOR_SUBDOMAIN, SEA_ROOT_DOMAIN } from './shared/utils/hosts'
import { PORT_LANGUAGES, SEA_LANGUAGE } from './shared/utils/languages'
import { TIDE_SWR_SECONDS } from './shared/utils/tides'
import { SEA_SITE } from './shared/utils/site'

const local = process.env.NODE_ENV === 'development' || process.env.SEA_LOCAL === '1'
const seaRoot = local ? 'localhost' : SEA_ROOT_DOMAIN

// Immutable social previews need a fresh signed path when their artwork changes.
const socialRevision = createHash('sha256')
  .update(readFileSync(new URL('./app/components/OgImage/Sea.takumi.vue', import.meta.url)))
  .update(readFileSync(new URL('./public/art/schooner.webp', import.meta.url)))
  .digest('hex').slice(0, 12)

const noStore = { 'cache-control': 'no-store' }
const ticketHeaders = { ...noStore, 'referrer-policy': 'no-referrer' }

// eslint-disable-next-line nuxt/nuxt-config-keys-order -- Keep Nuxt Tenancy and route scopes beside the module list.
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    'nuxt-tenancy',
    '@nuxtjs/sitemap',
    '@nuxtjs/robots',
    'nuxt-og-image',
    '@nuxtjs/i18n',
  ],

  tenancy: {
    rootDomains: [seaRoot],
    unknownHost: 'continue',
    tenants: seededPorts.map(port => !local && port.id === 'farisle'
      ? { ...port, addresses: [{ domain: FARISLE_DOMAIN }, { subdomain: port.id }] }
      : port),
    reservedSubdomains: [OPERATOR_SUBDOMAIN],
    // The proxy overwrites the protocol on every request. See docs/proxy.md.
    trustForwardedProto: true,
    ignorePaths: ['/healthz', '/_i18n'],
  },

  routeRules: {
    // Pages also declare their scope with definePageMeta.
    '/tides': { tenancy: 'tenant', swr: TIDE_SWR_SECONDS },

    '/api/leaks/sea': { tenancy: 'apex' },
    '/api/captains': { tenancy: 'apex', headers: noStore },
    '/api/harbour-office': { tenancy: 'apex', headers: noStore },

    // Private responses vary by cookie, even on the same host.
    '/api/captain': { tenancy: 'tenant', headers: noStore },
    '/api/voyage': { tenancy: 'tenant', headers: noStore },
    '/api/market': { tenancy: 'tenant', headers: noStore },
    '/api/market/**': { tenancy: 'tenant', headers: noStore },
    '/api/harbour-master': { tenancy: 'tenant', headers: noStore },
    '/api/dashboard': { tenancy: 'tenant', headers: noStore },

    // Both routes exchange a ticket in the URL for a host-only cookie.
    '/dock': { tenancy: 'tenant', robots: false, headers: ticketHeaders },
    '/harbour-master': { tenancy: 'tenant', robots: false, headers: ticketHeaders },

    // The operator handler checks the reserved host itself.
    '/api/operator': { headers: noStore },

    '/': { headers: noStore },
    '/api/ports': { headers: noStore },
    '/api/leaks/**': { headers: noStore },
    '/leaks': { headers: noStore },
    '/captains': { headers: noStore },
    '/found': { headers: noStore },
    '/market': { robots: false, headers: noStore },
    '/dashboard': { robots: false, headers: noStore },
    '/turned-away': { robots: false, headers: noStore },
  },

  $development: {
    runtimeConfig: {
      database: { path: '.data/ports.db' },
      leakRuns: { dir: '.data/leak-runs' },
      // Development only: builds never get it.
      seaSecret: 'development-secret-of-the-sea-not-for-production',
    },
  },

  $production: {
    runtimeConfig: {
      // Expand the signing secret at startup, keeping it out of the build.
      appSecret: '{{NUXT_SEA_SECRET}}',
      nitro: { envExpansion: true },
    },
  },

  devtools: { enabled: true },

  css: ['~/assets/css/main.css'],

  // Leave the origin to Nuxt Tenancy. Ports use their primary address,
  // www points at the apex in server/middleware/site-config.ts.
  site: SEA_SITE,
  // Fontsource bundles the two typefaces locally.
  ui: { fonts: false },
  appConfig: { seaRoot, socialRevision },

  // Nuxt 4.7 still passes the legacy CSS option to Vite 8 on both builds.
  vite: {
    plugins: [{
      name: 'nuxt-css-sourcemaps',
      config(config) {
        if (config.css?.devSourcemap === undefined)
          return
        const css = config.css.devSourcemap
        delete config.css.devSourcemap
        return { dev: { sourcemap: { css } } }
      },
    }],
  },

  runtimeConfig: {
    database: { path: 'data/ports.db', requirePrepared: false },
    jobsEnableFile: '',
    leakRuns: { dir: 'data/leak-runs' },
    seaSecret: '',
    seaEvent: '',
    seaSeedDay: '',
    harbourOfficeClosed: false,
  },

  // HTML and JSON can revalidate independently. Hydrate from the document's own observation.
  experimental: { payloadExtraction: 'client' },

  compatibilityDate: '2026-12-01',

  nitro: {
    typescript: {
      tsConfig: {
        include: ['../scripts/**/*'],
      },
    },
    experimental: {
      tasks: true,
    },
    scheduledTasks: {
      '*/10 * * * *': ['leaks:check', 'market:restock', 'ports:abandon'],
      // Check for a new UTC day hourly to catch up after a missed midnight.
      '0 * * * *': ['captains:rollover'],
    },
    virtual: {
      // Bundle the committed migrations for startup.
      '#migrations': () => `export default ${JSON.stringify(readMigrationFiles({
        migrationsFolder: fileURLToPath(new URL('server/database/migrations', import.meta.url)),
      }))}`,
    },
  },

  eslint: {
    config: {
      stylistic: true,
    },
  },

  // app/plugins/port-language.ts selects the locale from the port.
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: SEA_LANGUAGE,
    detectBrowserLanguage: false,
    locales: Object.entries(PORT_LANGUAGES).map(([code, name]) => ({ code, language: code, name, file: `${code}.json` })),
  },

  // Aliases share the primary site's signed image. See server/plugins/port-images.ts.
  ogImage: {
    security: {
      restrictRuntimeImagesToOrigin: true,
    },
  },
  sitemap: { cacheMaxAgeSeconds: false, autoI18n: false },
})
