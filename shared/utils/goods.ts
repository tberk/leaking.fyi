/**
 * The goods traded at sea. A port produces some of them, which makes them
 * cheap there, and wants others, which makes them dear. Their names are in
 * each language's messages, under `goods` (and `goodsInText`, as written in
 * the middle of a sentence), as the sea keeps no text translated.
 */
export const GOODS = {
  salt: { icon: 'i-lucide-gem' },
  fish: { icon: 'i-lucide-fish' },
  timber: { icon: 'i-lucide-trees' },
  wool: { icon: 'i-lucide-spool' },
  tea: { icon: 'i-lucide-leaf' },
  iron: { icon: 'i-lucide-anvil' },
} as const satisfies Record<string, { icon: string }>

export type GoodId = keyof typeof GOODS
