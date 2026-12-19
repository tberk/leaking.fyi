import { fileURLToPath } from 'node:url'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { seededPorts } from './server/data/sea'
import { customDomainsOf, OPERATOR_SUBDOMAIN, SEA_ROOTS } from './shared/utils/hosts'
import { PORT_LANGUAGES, SEA_LANGUAGE } from './shared/utils/languages'
import { SEA_SITE } from './shared/utils/site'

// https://nuxt.com/docs/api/configuration/nuxt-config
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
      // Nuxt's root secret, from which it derives a key for each purpose, such
      // as signing the URLs of social images. Unless NUXT_APP_SECRET is set,
      // it is the sea's secret, NUXT_SEA_SECRET, read when the server starts;
      // the sea derives its own keys from it with another salt. Development
      // has a secret that Nuxt generates.
      appSecret: '{{NUXT_SEA_SECRET}}',
      nitro: { envExpansion: true },
    },
    // Pages of a port on a domain of its own, requested on its subdomain,
    // redirect to its domain, its site URL: `farisle.leaking.fyi` to
    // `farisle.tberk.com`. Its API is answered on both. Production builds
    // only: development serves the island at `farisle.localhost`, which its
    // domain does not lead to.
    tenancy: {
      redirectToPrimaryHost: true,
    },
  },

  devtools: { enabled: true },

  css: ['~/assets/css/main.css'],

  // The site config of the apex. It names no `url`: Nuxt Tenancy sets one
  // per request from the host it resolved, the origin a port, the apex or
  // the operator host was requested on, with a port's `site` field on top.
  // `server/middleware/site-config.ts` adds what the module cannot know.
  site: SEA_SITE,

  runtimeConfig: {
    // NUXT_DATABASE_PATH. In the image, `/app/data` is a persistent volume. The
    // ports' stock and rumours are kept in it too (`server/plugins/port-storage.ts`).
    database: { path: 'data/ports.db' },
    // NUXT_LEAK_RUNS_DIR. Where the leak report's runs across the sea are kept;
    // `:memory:` keeps them as long as the server runs.
    leakRuns: { dir: 'data/leak-runs' },
    // NUXT_SEA_SECRET, at least 32 characters. Keys for signing session cookies
    // and docking tickets are derived from it. Without it, captains cannot sign
    // on or sail.
    seaSecret: '',
    // NUXT_SEA_EVENT, for tests: pins the event of every day, as
    // `<festival|storm|blockade>:<port>` or `none`. Empty: drawn from the seed.
    seaEvent: '',
    // NUXT_SEA_SEED_DAY, for tests: pins the date, as `YYYY-MM-DD`, that the
    // seed draws every day's prices, event and rumours from, so tests that
    // depend on them pass on any date. Empty: each day draws from its own.
    seaSeedDay: '',
    // NUXT_HARBOUR_OFFICE_CLOSED=true closes the harbour office on the apex:
    // no port is founded until it is unset. Ports already founded stay.
    harbourOfficeClosed: false,
  },

  routeRules: {
    // Nuxt Tenancy 0.6 varies the chart and quays by host. Separate owners
    // too, in case a previous owner's render finishes after invalidation.
    // The server sets this header in server/middleware/port-homes.ts.
    '/': { swr: 60, cache: { varies: ['x-port-id'] } },
    // Each host's sitemap, kept apart per host like `/`. Nuxt Tenancy turns
    // off the sitemap module's own cache, which is not kept apart per host,
    // and with that cache off the sitemap module answers `Cache-Control:
    // no-cache, no-store`, which Nitro does not store: each sitemap is
    // generated per request, as the site config guide says, and the rule
    // only takes effect if a later version lets Nitro keep it. The leak
    // report says which of the two happened.
    '/sitemap.xml': { swr: 600 },
    // Live checks, never kept by a cache.
    '/api/leaks/**': { headers: { 'cache-control': 'no-store' } },
    '/api/leaks/sea': { tenancy: 'apex' },
    // The captains' table, on the apex only. It moves with every trade.
    '/api/captains': { tenancy: 'apex', headers: { 'cache-control': 'no-store' } },
    '/captains': { headers: { 'cache-control': 'no-store' } },
    // A captain's own data: on a port only, and never cached, as route caches
    // vary by host, not by cookie.
    '/api/captain': { tenancy: 'tenant', headers: { 'cache-control': 'no-store' } },
    '/api/voyage': { tenancy: 'tenant', headers: { 'cache-control': 'no-store' } },
    // A port's market, told only to a ship docked there: never cached.
    '/api/market': { tenancy: 'tenant', headers: { 'cache-control': 'no-store' } },
    '/api/market/**': { tenancy: 'tenant', headers: { 'cache-control': 'no-store' } },
    '/market': { robots: false, headers: { 'cache-control': 'no-store' } },
    // Where a docking ticket is swapped for this host's session cookie. The
    // ticket is in the address, which no answer passes on as a referrer, and
    // no cache keeps.
    '/dock': { tenancy: 'tenant', robots: false, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } },
    // Why a ticket was turned away, for the captain it belonged to.
    '/turned-away': { robots: false, headers: { 'cache-control': 'no-store' } },
    // The harbour office founds ports on the apex only, and counts them as it goes.
    '/api/harbour-office': { tenancy: 'apex', headers: { 'cache-control': 'no-store' } },
    '/found': { headers: { 'cache-control': 'no-store' } },
    // Where a founding ticket is swapped for the harbour master's cookie of a
    // founded port's host: the ticket is in the address, as at `/dock`.
    '/harbour-master': { tenancy: 'tenant', robots: false, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } },
    // Whether this browser holds the harbour master's cookie, on a port only.
    '/api/harbour-master': { tenancy: 'tenant', headers: { 'cache-control': 'no-store' } },
    // The harbour master's dashboard of a founded port, for its harbour master
    // only: server-only data of the port, never kept by a cache.
    '/api/dashboard': { tenancy: 'tenant', headers: { 'cache-control': 'no-store' } },
    '/dashboard': { robots: false, headers: { 'cache-control': 'no-store' } },
    // The operator host's numbers. No scope: the operator host is neither the
    // apex nor a port, so the route answers 404 on other hosts itself.
    '/api/operator': { headers: { 'cache-control': 'no-store' } },
  },

  compatibilityDate: '2026-12-01',

  nitro: {
    typescript: {
      // The simulation script plays the server's economy, so it is checked
      // with the server's code.
      tsConfig: {
        include: ['../scripts/**/*'],
      },
    },
    experimental: {
      tasks: true,
    },
    scheduledTasks: {
      // Founded ports with no trade for 24 hours are removed within ten minutes.
      '*/10 * * * *': ['leaks:check', 'market:restock', 'ports:abandon'],
      // Days turn at midnight UTC. Every hour, so the schedule does not hang
      // on the server's time zone, and a missed midnight is caught up.
      '0 * * * *': ['captains:rollover'],
    },
    virtual: {
      // The committed migrations, read with Drizzle when the server is built,
      // so the server carries them and applies them when it starts.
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

  // A port's pages speak its language, and every other host English. The
  // locale comes from the port alone (`app/plugins/port-language.ts`): not
  // from the path, the browser or a cookie, so the cached quay stays one
  // entry per host, and a page is in its port's language from the first paint.
  i18n: {
    strategy: 'no_prefix',
    defaultLocale: SEA_LANGUAGE,
    detectBrowserLanguage: false,
    locales: Object.entries(PORT_LANGUAGES).map(([code, name]) => ({ code, language: code, name, file: `${code}.json` })),
  },

  // A social image per host, rendered from the request's site config
  // (`app/components/OgImage/Sea.takumi.vue`). The image's cache keeps one
  // entry per site URL, so per host; the leak report checks that it does.
  ogImage: {
    // Image URLs are signed with a key Nuxt derives from `appSecret`, so no
    // visitor can make an image of their own.
    security: {
      // Only an image of the host's own site: a request on any other host is refused.
      restrictRuntimeImagesToOrigin: true,
    },
  },

  tenancy: {
    // `localhost` serves the ports in development at `<port>.localhost:3000`.
    rootDomains: SEA_ROOTS,
    // The far island, on a domain of its own: `farisle.tberk.com`.
    customDomains: customDomainsOf(),
    // A port's own domain first, then the seeded ports on their subdomains,
    // then the port in the capital's bay, in the path of the root domain
    // (`leaking.fyi/calmcove`), then the founded ports, which only the lookup
    // resolver in `server/tenancy.ts` knows. Any other subdomain is uncharted
    // waters, a 404. The `path` resolver matches every port in `tenants`, so
    // `server/middleware/port-homes.ts` sends each port's pages to its home.
    resolvers: ['customDomain', 'subdomain', 'path', 'lookup'],
    // The seeded ports. Ports founded at the harbour office are found by the
    // lookup resolver, on their subdomains only.
    tenants: seededPorts,
    // The operator host, `harbourmaster.leaking.fyi`: never a port, and never
    // served what is scoped to the apex or to a port.
    reservedSubdomains: [OPERATOR_SUBDOMAIN],
    // Traefik, the only way in, ends TLS and overwrites `X-Forwarded-Proto`
    // on every request, so the header is the scheme the visitor used. With
    // it, `tenantFetch` passes the scheme on, and a cached route keeps one
    // entry per scheme as well as per host: a page that an in-process
    // request renders over plain HTTP is never handed to an HTTPS visitor.
    trustForwardedProto: true,
    // Coolify's health check calls the container by IP address, which is
    // neither a port nor the apex. The browser loads a language's messages
    // from `/_i18n` on the page's own host, uncharted waters included, whose
    // error page would otherwise get the module's 404 and show bare keys; the
    // messages are the same on every host.
    ignorePaths: ['/healthz', '/_i18n'],
  },
})
