import { describe, expect, it } from 'vitest'
import type { SeaHost } from '../../server/utils/sea-leaks'
import { FOUNDED_HOSTS_SAMPLED, otherSeaHosts, visitorProtocol } from '../../server/utils/sea-leaks'

const seaHosts: SeaHost[] = [
  { host: 'leaking.fyi', port: null, founded: false },
  { host: 'www.leaking.fyi', port: null, founded: false },
  { host: 'saltwick.leaking.fyi', port: 'saltwick', founded: false },
  { host: 'gullhaven.leaking.fyi', port: 'gullhaven', founded: false },
  ...Array.from({ length: 200 }, (_, index) => ({ host: `port${index}.leaking.fyi`, port: `port${index}`, founded: true })),
]

describe('the hosts a cookie check sends a cookie to', () => {
  it('are the apex, its www and every seeded port but this host, and a few founded ports', () => {
    const others = otherSeaHosts(seaHosts, 'saltwick.leaking.fyi')
    expect(others.slice(0, 3)).toEqual(['leaking.fyi', 'www.leaking.fyi', 'gullhaven.leaking.fyi'])
    expect(others).toHaveLength(3 + FOUNDED_HOSTS_SAMPLED)
    expect(new Set(others).size).toBe(others.length)
    for (const host of others.slice(3))
      expect(host).toMatch(/^port\d+\.leaking\.fyi$/)
  })

  it('never hold the founded port under test, and differ from run to run', () => {
    const drawn = new Set<string>()
    for (let run = 0; run < 20; run++) {
      const others = otherSeaHosts(seaHosts, 'port7.leaking.fyi')
      expect(others).not.toContain('port7.leaking.fyi')
      expect(others).toContain('saltwick.leaking.fyi')
      others.slice(4).forEach(host => drawn.add(host))
    }
    expect(drawn.size).toBeGreaterThan(FOUNDED_HOSTS_SAMPLED)
  })

  it('are every host but this one while few ports are founded', () => {
    const few = seaHosts.slice(0, 6)
    expect(otherSeaHosts(few, 'leaking.fyi').sort()).toEqual(few.slice(1).map(host => host.host).sort())
  })

  it('add the far island\'s subdomain, which answers as the island but is another host', () => {
    const island = [...seaHosts.slice(0, 4), { host: 'farisle.tberk.com', port: 'farisle', founded: false }]
    expect(otherSeaHosts(island, 'farisle.tberk.com', undefined, ['farisle.leaking.fyi'])).toEqual([
      'leaking.fyi',
      'www.leaking.fyi',
      'saltwick.leaking.fyi',
      'gullhaven.leaking.fyi',
      'farisle.leaking.fyi',
    ])
    expect(otherSeaHosts(island, 'saltwick.leaking.fyi', undefined, ['farisle.leaking.fyi'])).toContain('farisle.tberk.com')
    expect(otherSeaHosts(island, 'farisle.leaking.fyi', undefined, ['farisle.leaking.fyi'])).not.toContain('farisle.leaking.fyi')
  })
})

describe('the scheme an in-process request names', () => {
  it('is https for a host of the sea in production, as its visitors use', () => {
    expect(visitorProtocol('leaking.fyi', true)).toBe('https')
    expect(visitorProtocol('saltwick.leaking.fyi', true)).toBe('https')
    expect(visitorProtocol('farisle.tberk.com', true)).toBe('https')
  })

  it('is http on a local host and in development', () => {
    expect(visitorProtocol('localhost', true)).toBe('http')
    expect(visitorProtocol('saltwick.localhost', true)).toBe('http')
    expect(visitorProtocol('leaking.fyi', false)).toBe('http')
  })
})
