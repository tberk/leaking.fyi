import type { Tenancy } from '#tenancy'
import { isOperatorHost } from '../../shared/utils/hosts'
import { OPERATOR_SITE } from '../../shared/utils/site'

/** What the app adds to the site config of a host without a port. */
export interface HostSite {
  host?: string
  name?: string
  description?: string
  indexable?: false
}

// Tenancy sets the primary origin of a port and the requested origin of
// the apex and reserved hosts. Continued unknown hosts get no injection.
// Set their own host explicitly so the branded 404 ignores forwarded hosts.
export function hostSiteOf(tenancy: Tenancy | null): HostSite | null {
  if (!tenancy || tenancy.state === 'tenant')
    return null
  if (tenancy.state === 'unknown')
    return tenancy.host ? { host: tenancy.host, indexable: false } : null
  if (isOperatorHost(tenancy))
    return { ...OPERATOR_SITE, indexable: false }
  if (tenancy.state === 'reserved')
    return { indexable: false }
  return tenancy.subdomain ? { host: tenancy.rootDomain } : null
}
