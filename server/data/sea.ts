import type { GoodId } from '../../shared/utils/goods'

/** The domain the sea is served from. */
export const ROOT_DOMAIN = 'leaking.fyi'

/**
 * A port seeded from config: a tenant of the `subdomain` resolver, served at
 * `<id>.leaking.fyi`.
 *
 * `nuxt.config.ts` passes these to the `tenants` option, and server code reads
 * them for what the module does not hand out per request, such as the list of
 * ports on the sea chart. App code never imports this file: fields outside
 * `public` are server-only.
 */
export interface SeededPort {
  id: string
  public: {
    name: string
    flag: string
    chart: { x: number, y: number }
    produces: GoodId[]
  }
  harbourFee: number
  wants: GoodId[]
  canary: string
}

export const seededPorts: SeededPort[] = [
  {
    id: 'saltwick',
    public: {
      name: 'Saltwick',
      flag: '#c2410c',
      chart: { x: 240, y: 190 },
      produces: ['salt', 'fish'],
    },
    harbourFee: 4,
    wants: ['timber', 'tea'],
    canary: 'canary-saltwick-5e1f9a07c3d2',
  },
  {
    id: 'gullhaven',
    public: {
      name: 'Gullhaven',
      flag: '#0f766e',
      chart: { x: 690, y: 140 },
      produces: ['timber', 'wool'],
    },
    harbourFee: 6,
    wants: ['salt', 'iron'],
    canary: 'canary-gullhaven-b84c21e06f9a',
  },
  {
    id: 'tidemoor',
    public: {
      name: 'Tidemoor',
      flag: '#7c3aed',
      chart: { x: 520, y: 430 },
      produces: ['tea', 'iron'],
    },
    harbourFee: 5,
    wants: ['fish', 'wool'],
    canary: 'canary-tidemoor-27d3e8b51a4c',
  },
  {
    id: 'brinmouth',
    public: {
      name: 'Brinmouth',
      flag: '#be123c',
      chart: { x: 150, y: 440 },
      produces: ['salt', 'iron'],
    },
    harbourFee: 5,
    wants: ['wool', 'tea'],
    canary: 'canary-brinmouth-9c06d4e2b17f',
  },
  {
    id: 'kelpford',
    public: {
      name: 'Kelpford',
      flag: '#1d4ed8',
      chart: { x: 430, y: 110 },
      produces: ['fish', 'wool'],
    },
    harbourFee: 4,
    wants: ['iron', 'timber'],
    canary: 'canary-kelpford-41a7f3c80e5b',
  },
  {
    id: 'foamwell',
    public: {
      name: 'Foamwell',
      flag: '#4d7c0f',
      chart: { x: 830, y: 330 },
      produces: ['timber', 'tea'],
    },
    harbourFee: 7,
    wants: ['salt', 'fish'],
    canary: 'canary-foamwell-e2b59a16d8c3',
  },
]
