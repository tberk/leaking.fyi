export default defineNuxtConfig({
  modules: ['nuxt-tenancy'],
  routeRules: {
    '/': { swr: 60 },
  },
  compatibilityDate: '2026-12-01',
  tenancy: {
    rootDomains: ['localhost'],
    tenants: ['saltwick', 'gullhaven'],
  },
})
