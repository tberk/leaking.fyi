// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: ['@nuxt/eslint', '@nuxt/ui', 'nuxt-tenancy'],

  devtools: { enabled: true },

  css: ['~/assets/css/main.css'],

  compatibilityDate: '2026-12-01',

  eslint: {
    config: {
      stylistic: true,
    },
  },

  tenancy: {
    // `localhost` serves the ports in development at `<port>.localhost:3000`.
    rootDomains: ['leaking.fyi', 'localhost'],
    // Coolify's health check calls the container on `localhost`, which is
    // neither a port nor the apex in production.
    ignorePaths: ['/healthz'],
  },
})
