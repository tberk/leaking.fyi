import type { TenantPrivateData, TenantPublicData } from '#tenancy'
import type { PortSite } from '../../shared/utils/site'
import { portSite } from '../../shared/utils/site'

interface SeededPort {
  id: string
  public: Omit<TenantPublicData, 'slug'>
  private: TenantPrivateData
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
    private: {
      harbourFee: 4,
      wants: ['timber', 'tea'],
      charter: true,
      canary: 'canary-saltwick-5e1f9a07c3d2',
    },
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
    private: {
      harbourFee: 6,
      wants: ['salt', 'iron'],
      charter: true,
      canary: 'canary-gullhaven-b84c21e06f9a',
    },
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
    private: {
      harbourFee: 5,
      wants: ['fish', 'wool'],
      charter: true,
      canary: 'canary-tidemoor-27d3e8b51a4c',
    },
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
    private: {
      harbourFee: 5,
      wants: ['wool', 'tea'],
      charter: true,
      canary: 'canary-brinmouth-9c06d4e2b17f',
    },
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
    private: {
      harbourFee: 4,
      wants: ['iron', 'timber'],
      charter: true,
      canary: 'canary-kelpford-41a7f3c80e5b',
    },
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
    private: {
      harbourFee: 7,
      wants: ['salt', 'fish'],
      charter: true,
      canary: 'canary-foamwell-e2b59a16d8c3',
    },
    site: portSite('Foamwell'),
  },
  {
    id: 'farisle',
    public: {
      name: 'Farisle',
      flag: '#a21caf',
      chart: { x: 900, y: 80 },
      produces: ['tea', 'wool'],
      language: 'en',
    },
    private: {
      harbourFee: 8,
      wants: ['fish', 'iron'],
      charter: true,
      canary: 'canary-farisle-3f8d0b6e2a91',
    },
    site: portSite('Farisle'),
  },
  {
    id: 'calmcove',
    public: {
      name: 'Calmcove',
      flag: '#a16207',
      chart: { x: 600, y: 290 },
      produces: ['salt', 'tea'],
      language: 'en',
    },
    private: {
      harbourFee: 5,
      wants: ['fish', 'timber'],
      charter: true,
      canary: 'canary-calmcove-6b2e94d1c07a',
    },
    site: portSite('Calmcove'),
  },
]

// Only seeded ports have permanent names that double as IDs.
export const seededPorts = seeds.map(port => ({
  ...port,
  public: { ...port.public, slug: port.id },
}))
