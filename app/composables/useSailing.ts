import type { VoyageResponse } from '#shared/types/captains'

const SAIL_FAILURES: Record<number, string> = {
  403: 'noVoyages',
  409: 'moved',
  423: 'blockaded',
  429: 'tooMany',
}

/** The destination exchanges the ticket for a session on its own host. */
export function useSailing(enabled: Ref<boolean>, onFailure: (message: string) => void) {
  const port = useRequiredTenant()
  const { t } = useI18n()
  const sailingTo = ref<string | null>(null)
  const { data: ports, status: directoryStatus } = useFetch('/api/ports', {
    server: false,
    enabled,
    watch: [enabled],
    default: () => [],
  })

  async function sail(to: string) {
    if (sailingTo.value)
      return
    sailingTo.value = to
    try {
      const { url } = await $fetch<VoyageResponse>('/api/voyage', {
        method: 'POST',
        headers: { 'x-port-id': port.id },
        body: { to },
      })
      window.location.assign(url)
    }
    catch (error) {
      sailingTo.value = null
      const status = (error as { statusCode?: number } | null)?.statusCode ?? 0
      onFailure(t(`captain.failures.sail.${SAIL_FAILURES[status] ?? 'other'}`))
    }
  }

  return { ports, directoryStatus, sailingTo, sail }
}
