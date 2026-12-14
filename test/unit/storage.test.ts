import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { createStorage, prefixStorage } from 'unstorage'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SeaDatabase } from '../../server/database/open'
import { openDatabase } from '../../server/database/open'
import { databaseDriver, tenantStorageKey, writeStorageRow } from '../../server/database/storage'
import { withStockLock } from '../../server/utils/stock-lock'

const migrations = readMigrationFiles({
  migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
})

let dir: string
let opened: SeaDatabase[]

function open(path = join(dir, 'leaking.db')): SeaDatabase {
  const db = openDatabase(path, migrations)
  opened.push(db)
  return db
}

/** Nitro's storage with the ports' mounts on `db`, as `server/plugins/port-storage.ts` sets it up. */
function portStorage(db: SeaDatabase) {
  const storage = createStorage()
  for (const base of ['market', 'tavern'])
    storage.mount(base, databaseDriver({ base, database: () => db }))
  return storage
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-storage-'))
  opened = []
})

afterEach(() => {
  for (const db of opened) {
    if (db.$client.open)
      db.$client.close()
  }
  rmSync(dir, { recursive: true, force: true })
})

describe('the ports\' storage in the database', () => {
  it('keeps values across a restart of the server', async () => {
    const path = join(dir, 'leaking.db')
    const first = open(path)
    await portStorage(first).setItem('market:saltwick:stock:2026-12-14', { fish: 12, tea: 3 })
    await portStorage(first).setItem('tavern:saltwick:rumour:2026-12-14', { port: 'kelpford', heardAt: '2026-12-14T09:30:00.000Z' })
    first.$client.close()

    const storage = portStorage(open(path))
    expect(await storage.getItem('market:saltwick:stock:2026-12-14')).toEqual({ fish: 12, tea: 3 })
    expect(await storage.getItem('tavern:saltwick:rumour:2026-12-14')).toEqual({ port: 'kelpford', heardAt: '2026-12-14T09:30:00.000Z' })
  })

  it('overwrites, removes and tells what it holds', async () => {
    const storage = portStorage(open())
    const key = 'market:saltwick:stock:2026-12-14'
    expect(await storage.hasItem(key)).toBe(false)
    expect(await storage.getItem(key)).toBeNull()
    await storage.setItem(key, { fish: 12 })
    await storage.setItem(key, { fish: 11 })
    expect(await storage.hasItem(key)).toBe(true)
    expect(await storage.getItem(key)).toEqual({ fish: 11 })
    await storage.removeItem(key)
    expect(await storage.hasItem(key)).toBe(false)
  })

  it('keeps each port\'s keys, and each mount\'s, apart', async () => {
    const storage = portStorage(open())
    await storage.setItem('market:saltwick:stock:2026-12-13', 1)
    await storage.setItem('market:saltwick:stock:2026-12-14', 2)
    await storage.setItem('market:saltwickhaven:stock:2026-12-14', 3)
    await storage.setItem('market:kelpford:stock:2026-12-14', 4)
    await storage.setItem('tavern:saltwick:rumour:2026-12-14', 5)

    expect((await storage.getKeys('market:saltwick')).sort()).toEqual([
      'market:saltwick:stock:2026-12-13',
      'market:saltwick:stock:2026-12-14',
    ])
    expect(await storage.getKeys('tavern')).toEqual(['tavern:saltwick:rumour:2026-12-14'])

    // As `useTenantStorage(event, 'market')` reads it for Saltwick, when the
    // restock task removes the stock of earlier days.
    const saltwick = prefixStorage(storage, 'market:saltwick')
    expect((await saltwick.getKeys('stock')).sort()).toEqual(['stock:2026-12-13', 'stock:2026-12-14'])
    await saltwick.removeItem('stock:2026-12-13')
    expect(await saltwick.getKeys('stock')).toEqual(['stock:2026-12-14'])
    expect(await storage.getItem('market:saltwickhaven:stock:2026-12-14')).toBe(3)

    await storage.clear('tavern')
    expect(await storage.getKeys('tavern')).toEqual([])
    expect(await storage.getKeys('market')).toHaveLength(3)
  })

  it('reads `%` and `_` in a key as themselves, not as patterns', async () => {
    const storage = portStorage(open())
    await storage.setItem('market:a_b:stock', 1)
    await storage.setItem('market:axb:stock', 2)
    await storage.setItem('market:a%:stock', 3)
    expect(await storage.getKeys('market:a_b')).toEqual(['market:a_b:stock'])
    expect(await storage.getKeys('market:a%')).toEqual(['market:a%:stock'])
  })

  it('loses no change to the stock when trades in one port run at once', async () => {
    const storage = portStorage(open())
    const key = 'market:saltwick:stock:2026-12-14'
    await storage.setItem(key, { fish: 100, tea: 100 })

    // Each trade reads the stock, waits as a trade does for the ledger, and
    // writes the stock back with one good changed.
    const trade = (good: 'fish' | 'tea') => withStockLock('saltwick', async () => {
      const stock = (await storage.getItem<Record<string, number>>(key))!
      await new Promise(resolve => setTimeout(resolve, 1))
      await storage.setItem(key, { ...stock, [good]: stock[good]! - 1 })
    })
    await Promise.all(Array.from({ length: 40 }, (_, i) => trade(i % 2 ? 'fish' : 'tea')))
    expect(await storage.getItem(key)).toEqual({ fish: 80, tea: 80 })
  })
  it('reads a row written in a transaction as the item a port\'s tenant storage keeps', async () => {
    const db = open()
    const storage = portStorage(db)
    const key = tenantStorageKey('market', 'saltwick', 'stock:2026-12-14')
    expect(key).toBe('market:saltwick:stock:2026-12-14')
    db.transaction(tx => writeStorageRow(tx, key, JSON.stringify({ fish: 79 })))
    expect(await prefixStorage(storage, 'market:saltwick').getItem('stock:2026-12-14')).toEqual({ fish: 79 })
    expect(() => db.transaction((tx) => {
      writeStorageRow(tx, key, JSON.stringify({ fish: 1 }))
      throw new Error('the server stops')
    })).toThrow('the server stops')
    expect(await storage.getItem(key)).toEqual({ fish: 79 })
  })

  it('refuses a tenant id the module would encode in the key', () => {
    expect(() => tenantStorageKey('market', 'Salt Wick', 'stock')).toThrow('would be encoded')
    expect(tenantStorageKey('tavern', 'kelp-ford.2', 'rumour:2026-12-14')).toBe('tavern:kelp-ford.2:rumour:2026-12-14')
  })
})
