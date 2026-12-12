const DOCS_URL = 'https://nuxt-tenancy.tberk.com'

/** A page of the Nuxt Tenancy docs, such as `/guide/caching`. */
export function docsUrl(path: `/${string}`): string {
  return `${DOCS_URL}${path}`
}
