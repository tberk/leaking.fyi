export default defineNuxtConfig({
  routeRules: {
    '/': { swr: 60 },
  },
  compatibilityDate: '2026-12-01',
})
