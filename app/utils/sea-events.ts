import type { SeaEventKind, TodayEvent } from '#shared/types/market'

/** How each kind of event is told: what it is, and what a captain can see of it. */
export const SEA_EVENTS: Record<SeaEventKind, { icon: string, describe: (port: string) => string }> = {
  festival: { icon: 'i-lucide-party-popper', describe: port => `A festival in ${port}` },
  storm: { icon: 'i-lucide-cloud-lightning', describe: port => `A storm over ${port}` },
  blockade: { icon: 'i-lucide-ban', describe: port => `A blockade of ${port}: no ship may sail there today` },
}

/** Today's event, told with the name of its port. */
export function describeSeaEvent(event: TodayEvent): { icon: string, text: string } {
  const told = SEA_EVENTS[event.kind]
  return { icon: told.icon, text: told.describe(event.name) }
}
