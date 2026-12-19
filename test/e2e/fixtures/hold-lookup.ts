import { defineEventHandler, getRouterParam } from 'h3'
import { invalidateTenant } from '#imports'
import resolver from '../../../server/tenancy'

// Hold one real lookup after it has read the row. The original request may
// finish with that snapshot, but it must not populate the next owner's cache.
const host = 'mistholm.localhost'
const read = Promise.withResolvers<undefined>()
const resume = Promise.withResolvers<undefined>()

export default defineEventHandler(async (event) => {
  switch (getRouterParam(event, 'action')) {
    case 'hold': {
      await invalidateTenant({ host })
      const resolve = resolver.resolve
      resolver.resolve = async (...args) => {
        const answer = await resolve(...args)
        if (args[0] === host) {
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
      break
    case 'release':
      resume.resolve(undefined)
      break
  }
  return 'ok'
})
