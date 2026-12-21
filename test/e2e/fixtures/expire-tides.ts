import { defineEventHandler, getQuery } from 'h3'
import { useStorage } from '#imports'
import { readTideMark } from '../../../server/utils/leaks'
import { TIDE_SWR_SECONDS } from '../../../shared/utils/tides'

interface NitroCacheEntry {
  mtime?: number
  expires?: number
  value?: { body?: string }
}

/**
 * Ages cached Tide Report entries past their SWR window so e2e tests can
 * exercise real Nitro background revalidation without sleeping for a minute.
 * Pass `?ids=a,b` to target specific render IDs.
 */
export default defineEventHandler(async (event) => {
  const { ids: rawIds } = getQuery(event)
  const targetIds = typeof rawIds === 'string' && rawIds.length > 0
    ? new Set(rawIds.split(',').filter(Boolean))
    : null
  const ageMs = (TIDE_SWR_SECONDS + 1) * 1000
  const storage = useStorage<NitroCacheEntry>('cache')
  const ids: string[] = []
  for (const key of await storage.getKeys()) {
    const entry = await storage.getItem(key)
    const body = entry?.value?.body
    if (!entry || typeof body !== 'string')
      continue
    const mark = readTideMark('/tides', body) ?? readTideMark('/tides/_payload.json', body)
    if (!mark || (targetIds && !targetIds.has(mark.id)))
      continue
    const aged = new Date(Date.parse(mark.at) - ageMs).toISOString()
    entry.mtime = (entry.mtime ?? Date.now()) - ageMs
    if (entry.expires !== undefined)
      entry.expires -= ageMs
    entry.value!.body = body.replaceAll(mark.at, aged)
    await storage.setItem(key, entry)
    ids.push(mark.id)
  }
  return { expired: ids.length, ids }
})
