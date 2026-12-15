import { beforeAll, describe, expect, it, vi } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { GOOD_IDS, rumourSubject } from '../../server/utils/economy'
import { deriveSeaKey } from '../../server/utils/sea-secret'
import { tellRumour } from '../../server/utils/tavern'
import { rumourAge as tellAge, rumourText as tellRumourText } from '../../app/utils/sea-text'
import { translator } from '../i18n'

const seed = deriveSeaKey('a-secret-of-the-sea-for-the-tavern-tests', 'day-seed')
const ports = seededPorts.map(port => port.id)

/** The 365 days from 2027-01-01. */
const days = Array.from({ length: 365 }, (_, i) => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))

describe('the rumour a tavern hears', () => {
  it('is about another port, the same for the same day and port', () => {
    for (const day of days.slice(0, 30)) {
      for (const port of ports) {
        const subject = rumourSubject(seed, day, port, ports)!
        expect(subject.port).not.toBe(port)
        expect(ports).toContain(subject.port)
        expect(GOOD_IDS).toContain(subject.good)
        expect(['buy', 'sell']).toContain(subject.side)
        expect(rumourSubject(seed, day, port, ports)).toEqual(subject)
      }
    }
  })

  it('comes from the secret seed, not from the date alone', () => {
    const other = deriveSeaKey('another-secret-of-the-sea-for-the-tests', 'day-seed')
    const told = (key: Buffer) => days.slice(0, 30).map(day => rumourSubject(key, day, 'saltwick', ports))
    expect(told(other)).not.toEqual(told(seed))
  })

  it('tells of every other port, every good and both sides over a year', () => {
    for (const port of ports) {
      const subjects = days.map(day => rumourSubject(seed, day, port, ports)!)
      expect(new Set(subjects.map(subject => subject.port)).size).toBe(ports.length - 1)
      expect(new Set(subjects.map(subject => subject.good)).size).toBe(GOOD_IDS.length)
      expect(new Set(subjects.map(subject => subject.side)).size).toBe(2)
    }
    // No port's tavern tells of the same port every day.
    const told = days.map(day => rumourSubject(seed, day, 'saltwick', ports)!.port)
    for (const port of ports.filter(port => port !== 'saltwick'))
      expect(told.filter(id => id === port).length).toBeLessThan(days.length / 2)
  })

  it('has nothing to tell on a sea of one port', () => {
    expect(rumourSubject(seed, days[0]!, 'saltwick', ['saltwick'])).toBeNull()
    expect(rumourSubject(seed, days[0]!, 'saltwick', [])).toBeNull()
  })
})

describe('how the tavern tells a rumour', () => {
  const t = translator('en')
  const rumourAge = (minutes: number) => tellAge(t, minutes)
  const rumourText = (rumour: Parameters<typeof tellRumourText>[1]) => tellRumourText(t, rumour)

  it('says how old it is', () => {
    expect(rumourAge(0)).toBe('heard just now')
    expect(rumourAge(1)).toBe('heard 1 min ago')
    expect(rumourAge(59)).toBe('heard 59 min ago')
    expect(rumourAge(60)).toBe('heard 1 h ago')
    expect(rumourAge(125)).toBe('heard 2 h ago')
    expect(rumourAge(23 * 60 + 59)).toBe('heard 23 h ago')
  })

  it('says what a ship pays there, what the port pays, or that it is sold out', () => {
    expect(rumourText({ name: 'Kelpford', good: 'fish', side: 'buy', price: 6 })).toBe('At Kelpford, fish sells for 6 coins a unit.')
    expect(rumourText({ name: 'Gullhaven', good: 'salt', side: 'sell', price: 22 })).toBe('At Gullhaven, they pay 22 coins a unit for salt.')
    expect(rumourText({ name: 'Tidemoor', good: 'tea', side: 'sell', price: 1 })).toBe('At Tidemoor, they pay 1 coin a unit for tea.')
    expect(rumourText({ name: 'Brinmouth', good: 'iron', side: 'buy', price: null })).toBe('At Brinmouth, iron is sold out.')
  })
})

describe('the age of a rumour', () => {
  // The module's `getTenants()`, which the server auto-imports, names the port.
  beforeAll(() => {
    vi.stubGlobal('getTenants', () => seededPorts)
    return () => vi.unstubAllGlobals()
  })

  const rumour = { port: 'kelpford', good: 'fish', side: 'buy', price: 6, heardAt: '2027-03-01T09:15:30.000Z' } as const

  it('counts whole minutes since it was heard, and names its port', () => {
    expect(tellRumour(rumour, new Date('2027-03-01T09:16:29.000Z'))).toEqual({ ...rumour, name: 'Kelpford', ageMinutes: 0 })
    expect(tellRumour(rumour, new Date('2027-03-01T09:16:30.000Z')).ageMinutes).toBe(1)
    expect(tellRumour(rumour, new Date('2027-03-01T11:20:00.000Z')).ageMinutes).toBe(124)
  })

  it('is never negative, should a clock step back', () => {
    expect(tellRumour(rumour, new Date('2027-03-01T09:00:00.000Z')).ageMinutes).toBe(0)
  })
})
