import { ROOT_DOMAIN, seededPorts } from './server/data/sea'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/ui', 'nuxt-tenancy'],

  devtools: { enabled: true },

  css: ['~/assets/css/main.css'],

  routeRules: {
    // The chart on the apex and the quay on a port. Each host keeps its own
    // cache entry: the module adds `host` to `cache.varies`.
    '/': { swr: 60 },
    // Live checks, never kept by a cache.
    '/api/leaks/**': { headers: { 'cache-control': 'no-store' } },
  },

  compatibilityDate: '2026-12-01',

  eslint: {
    config: {
      stylistic: true,
    },
  },

  tenancy: {
    // `localhost` serves the ports in development at `<port>.localhost:3000`.
    rootDomains: [ROOT_DOMAIN, 'localhost'],
    // Only these are ports: any other subdomain is uncharted waters, a 404.
    tenants: seededPorts,
    // Coolify's health check calls the container by IP address, which is
    // neither a port nor the apex.
    ignorePaths: ['/healthz'],
  },
})
