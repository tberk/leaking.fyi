import type { LeakCheckId, LeakCheckStatus } from '#shared/types/leaks'

/** What each check of the leak report makes sure of, and the guide behind it. */
export const LEAK_CHECKS: Record<LeakCheckId, { title: string, guide: `/${string}` }> = {
  cache: { title: 'The cached page belongs to this host', guide: '/guide/caching' },
  payload: { title: 'No server-only data reaches the browser', guide: '/guide/tenant-data#where-each-field-goes' },
  cookie: { title: 'The session cookie is scoped to this host', guide: '/recipes/authentication' },
  ledger: { title: 'The ledger holds this port\'s trades only', guide: '/recipes/data-isolation' },
  sitemap: { title: 'The cached sitemap belongs to this host', guide: '/guide/site-config#caching-sitemaps' },
  image: { title: 'The cached social image belongs to this host', guide: '/guide/site-config' },
}

export const LEAK_STATUS: Record<LeakCheckStatus, { label: string, icon: string, color: string }> = {
  pass: { label: 'Passed', icon: 'i-lucide-circle-check', color: 'text-success' },
  fail: { label: 'Failed', icon: 'i-lucide-circle-x', color: 'text-error' },
  pending: { label: 'Nothing to check yet', icon: 'i-lucide-circle-dashed', color: 'text-dimmed' },
}
