import { defineEventHandler, getRouterParam } from 'h3'
import { invalidateTenantLookup } from '#imports'
import resolver from '../../../server/tenancy'

// Each hold pauses a lookup after it has read the row. Release them together
// so the requests finish with their snapshots after the owner changes.
const host = 'mistholm.leaking.fyi'
let read: PromiseWithResolvers<undefined>
const resume = Promise.withResolvers<undefined>()

export default defineEventHandler(async (event) => {
  switch (getRouterParam(event, 'action')) {
    case 'hold': {
      await invalidateTenantLookup({ host })
      read = Promise.withResolvers<undefined>()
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
