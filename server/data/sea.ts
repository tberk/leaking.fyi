import type { TenantPrivateData, TenantPublicData } from '#tenancy'
import { SEA_LANGUAGE } from '../../shared/utils/languages'
import { portSite } from '../../shared/utils/site'

interface SeededPort {
  id: string
  public: Omit<TenantPublicData, 'slug' | 'language'>
  private: TenantPrivateData
}

const seeds: SeededPort[] = [
  {
    id: 'coral',
    public: {
      name: 'Coral',
      flag: '#c2410c',
      chart: { x: 240, y: 190 },
      produces: ['salt', 'fish'],
    },
    private: {
      harbourFee: 4,
      wants: ['timber', 'tea'],
      charter: true,
      canary: 'canary-coral-5e1f9a07c3d2',
    },
  },
  {
    id: 'gull',
    public: {
      name: 'Gull',
      flag: '#0f766e',
      chart: { x: 690, y: 140 },
      produces: ['timber', 'wool'],
    },
    private: {
      harbourFee: 6,
      wants: ['salt', 'iron'],
      charter: true,
      canary: 'canary-gull-b84c21e06f9a',
    },
  },
  {
    id: 'reef',
    public: {
      name: 'Reef',
      flag: '#7c3aed',
      chart: { x: 520, y: 430 },
      produces: ['tea', 'iron'],
    },
    private: {
      harbourFee: 5,
      wants: ['fish', 'wool'],
      charter: true,
      canary: 'canary-reef-27d3e8b51a4c',
    },
  },
  {
    id: 'pearl',
    public: {
      name: 'Pearl',
      flag: '#be123c',
      chart: { x: 150, y: 440 },
      produces: ['salt', 'iron'],
    },
    private: {
      harbourFee: 5,
      wants: ['wool', 'tea'],
      charter: true,
      canary: 'canary-pearl-9c06d4e2b17f',
    },
  },
  {
    id: 'kelp',
    public: {
      name: 'Kelp',
      flag: '#1d4ed8',
      chart: { x: 430, y: 110 },
      produces: ['fish', 'wool'],
    },
    private: {
      harbourFee: 4,
      wants: ['iron', 'timber'],
      charter: true,
      canary: 'canary-kelp-41a7f3c80e5b',
    },
  },
  {
    id: 'foam',
    public: {
      name: 'Foam',
      flag: '#4d7c0f',
      chart: { x: 830, y: 330 },
      produces: ['timber', 'tea'],
    },
    private: {
      harbourFee: 7,
      wants: ['salt', 'fish'],
      charter: true,
      canary: 'canary-foam-e2b59a16d8c3',
    },
  },
  {
    id: 'isle',
    public: {
      name: 'Isle',
      flag: '#a21caf',
      chart: { x: 900, y: 80 },
      produces: ['tea', 'wool'],
    },
    private: {
      harbourFee: 8,
      wants: ['fish', 'iron'],
      charter: true,
      canary: 'canary-isle-3f8d0b6e2a91',
    },
  },
  {
    id: 'cove',
    public: {
      name: 'Cove',
      flag: '#a16207',
      chart: { x: 600, y: 290 },
      produces: ['salt', 'tea'],
    },
    private: {
      harbourFee: 5,
      wants: ['fish', 'timber'],
      charter: true,
      canary: 'canary-cove-6b2e94d1c07a',
    },
  },
]

// Keep the game in English across voyages. Founders can choose another locale.
export const seededPorts = seeds.map((port) => {
  const data = { ...port.public, slug: port.id, language: SEA_LANGUAGE }
  return { ...port, public: data, site: portSite(data) }
})
