import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { deriveSeaKey, openToken, signToken } from '../../server/utils/sea-secret'

const secret = 'a-secret-of-the-sea-for-unit-tests-only'
const key = deriveSeaKey(secret, 'docking-ticket')

describe('deriveSeaKey', () => {
  it('derives a 32-byte key per purpose, the same each time', () => {
    expect(key).toHaveLength(32)
    expect(deriveSeaKey(secret, 'docking-ticket')).toEqual(key)
    expect(deriveSeaKey(secret, 'captain-session')).not.toEqual(key)
    expect(deriveSeaKey('another-secret-of-the-sea-for-unit-tests', 'docking-ticket')).not.toEqual(key)
  })
})

describe('signToken and openToken', () => {
  const claims = { a: 1, b: 'two' }
  const token = signToken('t1', claims, key)

  it('reads back what it signed, under the same prefix and key', () => {
    expect(token).toMatch(/^t1\.[\w-]+\.[\w-]+$/)
    expect(openToken('t1', token, key)).toEqual(claims)
  })

  it('refuses a token under another prefix, even with the prefix swapped in', () => {
    expect(openToken('v1', token, key)).toBeNull()
    expect(openToken('v1', token.replace(/^t1\./, 'v1.'), key)).toBeNull()
  })

  it('refuses a token signed with another key', () => {
    expect(openToken('t1', token, deriveSeaKey(secret, 'captain-session'))).toBeNull()
  })

  it('refuses a token whose claims were changed', () => {
    const [prefix, , signature] = token.split('.')
    const changed = Buffer.from(JSON.stringify({ ...claims, a: 2 })).toString('base64url')
    expect(openToken('t1', `${prefix}.${changed}.${signature}`, key)).toBeNull()
  })

  it.each([
    ['an empty string', ''],
    ['too few parts', 't1.abc'],
    ['too many parts', `${token}.extra`],
    ['a signature cut short', token.slice(0, -4)],
  ])('refuses %s', (_, value) => {
    expect(openToken('t1', value, key)).toBeNull()
  })

  it('refuses a well-signed payload that is no JSON', () => {
    const payload = Buffer.from('not json').toString('base64url')
    const signature = createHmac('sha256', key).update(`t1.${payload}`).digest('base64url')
    expect(openToken('t1', `t1.${payload}.${signature}`, key)).toBeNull()
  })
})
