# HTTPS ingress for Nuxt Tenancy

The app resolves the original `Host` and trusts only the forwarded protocol. Apply the same policy on the apex, wildcard and custom domain. The origin must be reachable only through the trusted proxy.

| Request header at Nuxt | Required value |
| --- | --- |
| `Host` | Original public authority, including the port when non-default |
| `X-Forwarded-Host` | Absent, even when it would equal `Host` |
| `X-Forwarded-Proto` | A single `https` value set by the TLS terminator |

[Nuxt Tenancy’s Sitemap guard](https://nuxt-tenancy.tberk.com/guide/site-config#hosts-and-links) rejects any forwarded host when host trust is off. A proxy can generate this header after sanitizing incoming requests. The result is a working quay and an HTTP 400 on `/sitemap.xml`. The in-process leak report reaches Nitro directly, so it cannot detect this deployment error.

## Traefik example

Attach this [headers middleware](https://doc.traefik.io/traefik/reference/routing-configuration/http/middlewares/headers/) to **each HTTPS router** serving the game, alongside the existing access controls. Keep host forwarding enabled. Redirect plain HTTP to HTTPS before it reaches these routers.

```yaml
http:
  middlewares:
    leaking-origin:
      headers:
        customRequestHeaders:
          X-Forwarded-Host: ""
          X-Forwarded-Proto: "https"
```

With the file provider, reference it as `leaking-origin@file`. Leave `trustForwardedHost` off. [Site Config reads forwarding headers](https://nuxt-tenancy.tberk.com/guide/proxies) before application middleware runs.

## Request limits

Admit only [Cloudflare source networks](https://www.cloudflare.com/ips/) before trusting [`CF-Connecting-IP`](https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-connecting-ip). Keep the app port off the public network. Apply the same controls on every HTTPS router, including the custom domain.

- Use [Traefik rate limiting](https://doc.traefik.io/traefik/reference/routing-configuration/http/middlewares/ratelimit/) keyed by `CF-Connecting-IP`. Start at 12 requests per second with a burst of 100 for page assets. Allow up to 40 concurrent requests per address. Check for 429 responses on shared networks.
- Cap [request buffering](https://doc.traefik.io/traefik/reference/routing-configuration/http/middlewares/buffering/) at 8,192 bytes and disable response buffering. The game has no uploads. Send writes with a known length. The [server](../server/middleware/request-size.ts) rejects oversized writes with 413 and transfer-encoded writes with 411.
- Set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`. The game needs no framing, plugins or external base URL. Use `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'`.

The [app quotas](../server/utils/rate-limits.ts) span hosts in one process. Production allows 10 sign-ons and three successful foundings per hour per IPv4 address or IPv6 /64. Missing and malformed addresses share one quota. The localhost build skips those two limits. Captain, ticket and dashboard limits still apply. Quotas reset at restart.

**Run live checks** allows six requests per client per minute, 30 per minute overall and two simultaneous runs. A refusal returns 429 with `Retry-After`. Reading stored results and running scheduled checks use separate paths. Test exhaustion only on a disposable instance.

## How Nuxt uses the request

The [tenancy settings](../nuxt.config.ts) enable `trustForwardedProto` because the proxy overwrites the header. Nuxt Tenancy passes that scheme to `tenantFetch` and separates cached Tide Reports by scheme, host and owner. An internal HTTP render cannot warm the HTTPS entry.

The [market reader](../server/plugins/port-market.ts) uses the admitted request to pin the API GET to the same port, even if the hostname changes hands during rendering. The API receives the captain’s cookie and checks its own route scope and docking permissions. Keep the page and API out of shared caches. Two visitors on the same host can see different results.

The app excludes two paths from tenant resolution. Coolify checks `/healthz` by container IP. The browser loads shared translations from `/_i18n` on the current host, including on an unknown host’s error page. For gameplay requests on unknown hosts, [application middleware](../server/middleware/port-homes.ts) returns a `no-store` 404 before route caching.

## External caching

Bypass edge storage for dynamic documents, APIs, redirects, XML and both Tide Report paths. Nitro owns the 60-second SWR window. On reusable hosts include `/_og/` and `/robots.txt`. The app sends `no-store` for those responses while a port is founded. Existing browser copies may survive until expiry. Purge prior CDN entries, including those for retired hosts, and inspect cache rules in both zones. Limit custom-domain changes to the game.

## Verify through the public edge

1. Confirm the three headers at the app boundary. Check the apex, `www`, two ports and both Farisle addresses.
2. Fetch `/sitemap.xml` twice on each host. Expect HTTP 200, `no-store`, HTTPS links and fresh generation times. The apex and `www` list `/`, `/captains`, `/found`, `/how-it-works` and `/leaks` on the apex. Ports list their quay and Tide Report. Both Farisle hosts name the custom domain. An unknown host gets 404.
3. Check `/robots.txt`, the canonical link and the signed PNG from the quay HTML. Fetch the image at its published origin. Confirm that the operator and any founded ports remain excluded from indexing.
4. On a disposable founded host behind equivalent ingress, fetch the same signed PNG twice. Expect `no-store` both times, even on an origin image cache hit. Check the same header on `robots.txt`. Inspect `Age` and CDN cache status. Request the warm URL after a flag edit and again after retirement. Both should return 404. Repeat after re-founding the name on the fixture.
5. Compare a port’s Tide Report render ID with its live check. Repeat on a second port. Keep external caches off XML and clear obsolete pages, payloads, redirects and images when changing owners or deployments.
