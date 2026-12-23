import { fileURLToPath } from 'node:url'
import { setup } from '@nuxt/test-utils/e2e'
import { fetchWithHost } from 'nuxt-tenancy/test-utils/e2e'
import { describe, expect, it } from 'vitest'
import { CACHE_LEAK } from '../../app/utils/cache-leak'

const example = (name: string) => fileURLToPath(new URL(`../../examples/shared-cache/${name}`, import.meta.url))

/**
 * Requests the same page from each host in turn. Test Utils polls `/` until the
 * server answers, which fills that entry, so every host shares this fresh one.
 */
async function visitInOrder() {
  const pages = []
  for (const { host } of CACHE_LEAK) {
    const res = await fetchWithHost('/?visit', host)
    expect(res.status, host).toBe(200)
    pages.push(/<h1>([^<]*)<\/h1>/.exec(res.body)?.[1])
  }
  return pages
}

describe('the shared cache example without Nuxt Tenancy', async () => {
  await setup({ rootDir: example('without') })

  it('resolves each host but serves the first page to all of them', async () => {
    // With an entry each, every host gets its own page: the middleware is right.
    for (const { host, own } of CACHE_LEAK)
      expect((await fetchWithHost(`/?own=${own}`, host)).body).toContain(`<h1>${own}</h1>`)
    expect(await visitInOrder()).toEqual(CACHE_LEAK.map(visit => visit.without))
  })
})

describe('the shared cache example with Nuxt Tenancy', async () => {
  await setup({ rootDir: example('with') })

  it('serves each host its own page on first and repeat visits', async () => {
    const own = CACHE_LEAK.map(visit => visit.own)
    expect(await visitInOrder()).toEqual(own)
    expect(await visitInOrder()).toEqual(own)
  })
})
