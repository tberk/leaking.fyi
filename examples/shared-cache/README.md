# See a tenant leak

Both apps cache `/` for 60 seconds and print the tenant for the current host. The [first](without) finds the tenant in its own middleware. The [second](with) uses Nuxt Tenancy.

From the repository root, install the dependencies with `pnpm install`. Then build and start one app.

```sh
pnpm exec nuxt build examples/shared-cache/without
node examples/shared-cache/without/.output/server/index.mjs
```

Within 60 seconds, open [Saltwick](http://saltwick.localhost:3000/) and then [Gullhaven](http://gullhaven.localhost:3000/). Both show `saltwick`. Stop the server, repeat the commands with `with` in place of `without` and Gullhaven shows `gullhaven`.

By default, Nitro’s route cache key leaves out the hostname. In plain Nuxt, `cache: { swr: true, maxAge: 60, varies: ['host'] }` fixes this rule. Nuxt Tenancy adds the host and tenant ID to the key of [every cached route rule](https://nuxt-tenancy.tberk.com/guide/caching).

[The test](../../test/e2e/shared-cache.test.ts) builds both apps and checks the results shown on the [leak report](https://leaking.fyi/leaks#cache-leak).
