/**
 * A port's pages speak its language, and every other host English: the
 * locale comes from the tenant, whatever the path, the browser or a cookie
 * say. Every switch of the locale, the first one while the page renders on
 * the server included, is turned to the port's language, so the server
 * renders in it, the browser hydrates in it, and no page shows English first.
 *
 * Registered before the i18n module sets its first locale, which is why it
 * runs early; the tenant is read when the switch happens, by then resolved.
 */
export default defineNuxtPlugin({
  name: 'port-language',
  enforce: 'pre',
  setup(nuxtApp) {
    const tenant = useTenant()
    nuxtApp.hook('i18n:beforeLocaleSwitch', (switching) => {
      switching.newLocale = languageOf(tenant.value)
    })
  },
})
