# Checking tenant isolation

Open **Ship’s log** in the header to inspect the host, tenant ID, resolution source, language and route scope. Then compare the checks for two ports or open the [full leak report](https://leaking.fyi/leaks).

## Compare two cache entries

Open [Coral’s Tide Report](https://coral.leaking.fyi/tides) and [Gull’s](https://gull.leaking.fyi/tides). Each time you open the log it requests the public HTML once on the same origin and compares the host, tenant ID and render ID with the open document. Reload within 60 seconds of the observation to see a warm hit. After expiry the first reader can still see that copy while Nitro refreshes it.

To isolate the effect of the host, compare [Isle’s custom domain](https://farisle.tberk.com/tides) and [its alias](https://isle.leaking.fyi/tides). Both show tenant ID `isle` with different render IDs.

Only [`/tides` and its generated `/tides/_payload.json`](../nuxt.config.ts) use 60-second stale-while-revalidate caching. Both require a tenant. [Nuxt Tenancy](https://nuxt-tenancy.tberk.com/guide/caching) separates entries by owner, requested host and scheme. HTML and JSON refresh independently, so the document hydrates from its own inline observation. Requests with queries redirect to the clean path before caching. The sea chart and quays render fresh.

## See a leak

The checks on this site should always pass. To see a failure, compare the [two shared cache apps](../examples/shared-cache/README.md). The [homepage](../app/components/CacheLeak.vue) and [leak report](https://leaking.fyi/leaks#cache-leak) show their results and never serve a leaked page themselves. A [test](../test/e2e/shared-cache.test.ts) builds both apps and compares what they serve with the [published results](../app/utils/cache-leak.ts).

## Which checks run when

- **Opening the log** [reads the stored result](../server/api/leaks/latest.get.ts) for this host and owner. The log flags missing results, previous owners, older builds and checks at least 20 minutes old. The Tide Report comparison above is separate. Opening the log never starts the six probes.
- **Run live checks** [tests this host](../server/api/leaks/index.get.ts) with isolated credentials. It leaves the stored report untouched.
- **Every ten minutes** the [scheduled run](../server/utils/sea-leaks.ts) checks the apex, `www`, the reserved operator, every port and Isle’s production alias. It stores the latest result and retains the last failure across builds.
- **Opening the [full report](../app/pages/leaks.vue)** starts a sea-wide run if this build has no stored result yet. A result at least 20 minutes old stays on the page with a warning that it is out of date. The log distinguishes that on-demand result from a scheduled one.

## What the six checks mean

The [checks](../server/utils/leaks.ts) use allowlisted in-process requests. A port check signs on a temporary captain for the cookie and ledger checks and signs off afterwards. It never uses the visitor’s session. If the port closes or expires during a check, [retirement](../server/utils/founded-ports.ts) removes its temporary captains before moving players’ ships. The retired host still refuses sign-off.

| Check | Expected observation |
| --- | --- |
| Cache | Two reads of `/` identify the requested host and carry `no-store`. On ports, the Tide Report HTML and payload each show the correct owner, a repeatable fresh render and eventual refresh if a stale entry appears. |
| Payload | The sampled pages and APIs return the expected status and content for that host. For example, `/api/ports` must return HTTP 200 with a nonempty list of ports. The probe searches response bodies, including errors, for private markers called canaries from every port. |
| Cookie | A port recognises its own test captain and sets a host-only cookie. Other ports return HTTP 200 with `{"captain":null}` when given that cookie. The apex, `www` and the reserved operator deny `/api/captain` with 404. |
| Ledger | On a port, a stranger gets 401 from `/api/market` and sees no market board. A docked captain receives that port’s market and only its trades. An empty ledger is valid. The apex, `www` and operator return 404. |
| Sitemap | Repeated XML reads use `no-store` and list pages in scope on the expected origin. Any sitemap named in `robots.txt` belongs to that site. |
| Image | The homepage names the expected canonical URL and social image. Two image reads on the same host return identical bytes. A comparison host renders different bytes for the same path. |

For each test cookie, the [host selection](../server/utils/sea-leaks.ts) includes every other permanent address and up to three randomly selected other founded ports. An HTTP 500 from another host’s `/api/captain` or from `/api/ports` must fail the check. An unavailable endpoint gives no evidence that isolation worked.

A pass covers the sampled responses. Canary checks can only detect the markers they search for. Production probes use HTTPS for the cache keys but reach Nitro directly. [Verify the public proxy and external caches](proxy.md#verify-through-the-public-edge) separately.
