/**
 * The goods traded at sea. A port produces some of them, which makes them
 * cheap there, and wants others, which makes them dear.
 */
export const GOODS = {
  salt: { name: 'Salt', icon: 'i-lucide-gem' },
  fish: { name: 'Fish', icon: 'i-lucide-fish' },
  timber: { name: 'Timber', icon: 'i-lucide-trees' },
  wool: { name: 'Wool', icon: 'i-lucide-spool' },
  tea: { name: 'Tea', icon: 'i-lucide-leaf' },
  iron: { name: 'Iron', icon: 'i-lucide-anvil' },
} as const satisfies Record<string, { name: string, icon: string }>

export type GoodId = keyof typeof GOODS
