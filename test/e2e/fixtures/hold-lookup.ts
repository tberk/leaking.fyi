import { defineEventHandler, getRouterParam } from 'h3'
import { invalidateTenantLookup } from '#imports'
import resolver from '../../../server/tenancy'

// Hold one real lookup after it has read the row. The original request may
// finish with that snapshot, but it must not populate the next owner's cache.
const host = 'mistholm.leaking.fyi'
const read = Promise.withResolvers<undefined>()
const resume = Promise.withResolvers<undefined>()

export default defineEventHandler(async (event) => {
  switch (getRouterParam(event, 'action')) {
    case 'hold': {
      await invalidateTenantLookup({ host })
      const resolve = resolver.resolve
      resolver.resolve = async (...args) => {
        const answer = await resolve(...args)
        if (args[0].host === host) {
          resolver.resolve = resolve
          read.resolve(undefined)
          await resume.promise
        }
        return answer
      }
      break
    }
    case 'wait':
      await read.promise
      // Let the owner's DELETE resolve independently of this pending read.
      await invalidateTenantLookup({ host })
      break
    case 'release':
      resume.resolve(undefined)
      break
  }
  return 'ok'
})
