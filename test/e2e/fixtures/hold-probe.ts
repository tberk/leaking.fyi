import { defineEventHandler, getRouterParam } from 'h3'
import { useNitroApp } from '#imports'

// Pause the probe after sign-on commits, before it can read the cookie.
let signedOn: PromiseWithResolvers<undefined>
let resume: PromiseWithResolvers<undefined>

export default defineEventHandler(async (event) => {
  switch (getRouterParam(event, 'action')) {
    case 'hold': {
      signedOn = Promise.withResolvers<undefined>()
      resume = Promise.withResolvers<undefined>()
      const app = useNitroApp()
      const fetch = app.localFetch
      app.localFetch = async (path, init) => {
        const response = await fetch(path, init)
        if (path === '/api/captain' && init?.method === 'POST' && response.status === 201) {
          app.localFetch = fetch
          signedOn.resolve(undefined)
          await resume.promise
        }
        return response
      }
      break
    }
    case 'wait':
      await signedOn.promise
      break
    case 'release':
      resume.resolve(undefined)
      break
  }
  return 'ok'
})
