const DOCS_URL = 'https://nuxt-tenancy.tberk.com'

/** A page of the Nuxt Tenancy docs, such as `/guide/caching`. */
export function docsUrl(path: `/${string}`): string {
  return `${DOCS_URL}${path}`
}

/** This project's public repository. */
export const REPOSITORY_URL = 'https://github.com/tberk/leaking.fyi'

/** A file in the repository on GitHub, by its path from the root. */
export function sourceUrl(path: string): string {
  return `${REPOSITORY_URL}/blob/main/${path}`
}
