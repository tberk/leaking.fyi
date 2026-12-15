import type { SeaEventKind } from '#shared/types/market'

/**
 * How each kind of event is drawn. What it is, and what a captain can see of
 * it, is told in each language's messages, under `events.<kind>`.
 */
export const SEA_EVENTS: Record<SeaEventKind, { icon: string }> = {
  festival: { icon: 'i-lucide-party-popper' },
  storm: { icon: 'i-lucide-cloud-lightning' },
  blockade: { icon: 'i-lucide-ban' },
}
