import type { TenancyScope } from '#tenancy'
import { getRouteRules } from '#app'

// The module writes the scope of a `tenancy` route rule into the rule's
// `appMiddleware` under these names, as the app sees no other key of a rule.
const RULE_MIDDLEWARE: Record<string, TenancyScope> = {
  'nuxt-tenancy-scope-tenant': 'tenant',
  'nuxt-tenancy-scope-apex': 'apex',
}

function middlewareNames(value: unknown): string[] {
  if (typeof value === 'string')
    return [value]
  if (Array.isArray(value))
    return value.filter((name): name is string => typeof name === 'string')
  if (value && typeof value === 'object')
    return Object.entries(value).filter(([, enabled]) => enabled).map(([name]) => name)
  return []
}

/**
 * The scope of the current route: the one its page sets with
 * `definePageMeta`, and the one a `tenancy` route rule gives its path.
 */
export function useRouteScope() {
  const route = useRoute()
  return computed(() => {
    const names = middlewareNames(getRouteRules({ path: route.path }).appMiddleware)
    const rule = names.map(name => RULE_MIDDLEWARE[name]).find(Boolean) ?? null
    return { page: (route.meta.tenancy as TenancyScope | undefined) ?? null, rule }
  })
}
