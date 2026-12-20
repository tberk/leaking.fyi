import type { LeakCheckId, LeakCheckStatus } from '#shared/types/leaks'

/** What each check of the leak report makes sure of, and the guide behind it. */
export const LEAK_CHECKS: Record<LeakCheckId, { label: string, title: string, guide: `/${string}` }> = {
  cache: { label: 'Cache', title: 'Cache isolation', guide: '/guide/caching' },
  payload: { label: 'Public data', title: 'No server-only data reaches the browser', guide: '/guide/tenant-data#where-each-field-goes' },
  cookie: { label: 'Session cookie', title: 'The session cookie is scoped to this host', guide: '/recipes/authentication' },
  ledger: { label: 'Trade ledger', title: 'The ledger holds this port\'s trades only', guide: '/recipes/data-isolation' },
  sitemap: { label: 'Sitemap', title: 'The sitemap belongs to this host', guide: '/guide/site-config#caching-sitemaps' },
  image: { label: 'Social image', title: 'The cached social image belongs to this host', guide: '/guide/site-config' },
}

export const LEAK_STATUS: Record<LeakCheckStatus, { label: string, icon: string, color: string }> = {
  pass: { label: 'Passed', icon: 'i-lucide-circle-check', color: 'text-success' },
  fail: { label: 'Failed', icon: 'i-lucide-circle-x', color: 'text-error' },
  pending: { label: 'Nothing to check yet', icon: 'i-lucide-circle-dashed', color: 'text-dimmed' },
}
