import type { GoodId } from '../../shared/utils/goods'
import type { PortLanguage } from '../../shared/utils/languages'
import { PORT_DOMAINS, SEA_ROOT_DOMAIN } from '../../shared/utils/hosts'
import type { PortSite } from '../../shared/utils/site'
import { portSite } from '../../shared/utils/site'

/** The domain the sea is served from. */
export const ROOT_DOMAIN = SEA_ROOT_DOMAIN

/**
 * A port seeded from config: a tenant of the `subdomain` resolver, served at
 * `<id>.leaking.fyi`, of the `customDomain` resolver on a domain of its own
 * (`PORT_DOMAINS`), with its subdomain redirecting there, or of the `path`
 * resolver in the capital's bay at `leaking.fyi/<id>` (`BAY_PORTS`), with its
 * subdomain redirecting there.
 *
 * `nuxt.config.ts` passes these to the `tenants` option, and the server reads
 * them back from the module with `getTenants()`, so the running app has one
 * list of ports. App code never imports this file: fields outside `public` are
 * server-only.
 */
export interface SeededPort {
  id: string
  public: {
    name: string
    flag: string
    chart: { x: number, y: number }
    produces: GoodId[]
    /** The language its pages speak. */
    language: PortLanguage
  }
  harbourFee: number
  wants: GoodId[]
  /** Every seeded port holds the sea's charter, which gives it the full market. */
  charter: true
  canary: string
  /** The port's site config: its name and description for search engines and social images. */
  site: PortSite
}

const seeds: SeededPort[] = [
  {
    id: 'saltwick',
    public: {
      name: 'Saltwick',
      flag: '#c2410c',
      chart: { x: 240, y: 190 },
      produces: ['salt', 'fish'],
      language: 'en',
    },
    harbourFee: 4,
    wants: ['timber', 'tea'],
    charter: true,
    canary: 'canary-saltwick-5e1f9a07c3d2',
    site: portSite('Saltwick'),
  },
  {
    id: 'gullhaven',
    public: {
      name: 'Gullhaven',
      flag: '#0f766e',
      chart: { x: 690, y: 140 },
      produces: ['timber', 'wool'],
      language: 'nl',
    },
    harbourFee: 6,
    wants: ['salt', 'iron'],
    charter: true,
    canary: 'canary-gullhaven-b84c21e06f9a',
    site: portSite('Gullhaven'),
  },
  {
    id: 'tidemoor',
    public: {
      name: 'Tidemoor',
      flag: '#7c3aed',
      chart: { x: 520, y: 430 },
      produces: ['tea', 'iron'],
      language: 'fr',
    },
    harbourFee: 5,
    wants: ['fish', 'wool'],
    charter: true,
    canary: 'canary-tidemoor-27d3e8b51a4c',
    site: portSite('Tidemoor'),
  },
  {
    id: 'brinmouth',
    public: {
      name: 'Brinmouth',
      flag: '#be123c',
      chart: { x: 150, y: 440 },
      produces: ['salt', 'iron'],
      language: 'en',
    },
    harbourFee: 5,
    wants: ['wool', 'tea'],
    charter: true,
    canary: 'canary-brinmouth-9c06d4e2b17f',
    site: portSite('Brinmouth'),
  },
  {
    id: 'kelpford',
    public: {
      name: 'Kelpford',
      flag: '#1d4ed8',
      chart: { x: 430, y: 110 },
      produces: ['fish', 'wool'],
      language: 'de',
    },
    harbourFee: 4,
    wants: ['iron', 'timber'],
    charter: true,
    canary: 'canary-kelpford-41a7f3c80e5b',
    site: portSite('Kelpford'),
  },
  {
    id: 'foamwell',
    public: {
      name: 'Foamwell',
      flag: '#4d7c0f',
      chart: { x: 830, y: 330 },
      produces: ['timber', 'tea'],
      language: 'es',
    },
    harbourFee: 7,
    wants: ['salt', 'fish'],
    charter: true,
    canary: 'canary-foamwell-e2b59a16d8c3',
    site: portSite('Foamwell'),
  },
  {
    // The far island, on a domain of its own outside the sea's root domain
    // (`PORT_DOMAINS`), drawn at the far edge of the chart. Its goods and its
    // fee, the sea's dearest, were picked with the simulation (`pnpm simulate`).
    id: 'farisle',
    public: {
      name: 'Farisle',
      flag: '#a21caf',
      chart: { x: 900, y: 80 },
      produces: ['tea', 'wool'],
      language: 'en',
    },
    harbourFee: 8,
    wants: ['fish', 'iron'],
    charter: true,
    canary: 'canary-farisle-3f8d0b6e2a91',
    site: { ...portSite('Farisle'), url: `https://${PORT_DOMAINS.farisle}` },
  },
  {
    // The port in the capital's bay, with no host of its own: it lives in the
    // path of the sea's root domain (`BAY_PORTS`), drawn beside the capital
    // on the chart. Its goods and its fee were picked with the simulation.
    id: 'calmcove',
    public: {
      name: 'Calmcove',
      flag: '#a16207',
      chart: { x: 600, y: 290 },
      produces: ['salt', 'tea'],
      language: 'en',
    },
    harbourFee: 5,
    wants: ['fish', 'timber'],
    charter: true,
    canary: 'canary-calmcove-6b2e94d1c07a',
    site: portSite('Calmcove'),
  },
]

// Only seeded ports have permanent names that double as IDs.
export const seededPorts = seeds.map(port => ({
  ...port,
  public: { ...port.public, slug: port.id },
}))
