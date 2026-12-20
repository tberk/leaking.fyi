import type { LeakCheckId, LeakCheckStatus } from '#shared/types/leaks'

/** What each check of the leak report makes sure of, and the guide behind it. */
export const LEAK_CHECKS: Record<LeakCheckId, { label: string, title: string, guide: `/${string}` }> = {
  cache: { label: 'Cache', title: 'Cache isolation', guide: '/guide/caching' },
  payload: { label: 'Public data', title: 'Public data and private canaries', guide: '/guide/tenant-data#where-each-field-goes' },
  cookie: { label: 'Session cookie', title: 'Host-only session cookies', guide: '/recipes/authentication' },
  ledger: { label: 'Trade ledger', title: 'Trade ledger isolation', guide: '/recipes/data-isolation' },
  sitemap: { label: 'Sitemap', title: 'Sitemap URLs and route scopes', guide: '/guide/site-config#caching-sitemaps' },
  image: { label: 'Social image', title: 'Social images across hosts', guide: '/guide/site-config' },
}

export const LEAK_STATUS: Record<LeakCheckStatus, { label: string, icon: string, color: string }> = {
  pass: { label: 'Passed', icon: 'i-lucide-circle-check', color: 'text-success' },
  fail: { label: 'Failed', icon: 'i-lucide-circle-x', color: 'text-error' },
  pending: { label: 'Nothing to check yet', icon: 'i-lucide-circle-dashed', color: 'text-dimmed' },
}
