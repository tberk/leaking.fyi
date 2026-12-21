# Single-instance deployment and rollback

## Production configuration

Run **one server process**. Jobs, locks and lookup caches are local to it. Stop the old instance before starting another against the same volume.

Set runtime variables when starting the server. Keep secrets out of build arguments and image layers. The [Docker image](../Dockerfile) listens on port 3000. Mount a volume at `/app/data` to persist data.

The [HTTPS proxy](proxy.md) must preserve `Host`, remove **every** `X-Forwarded-Host` and set one `X-Forwarded-Proto: https`. Check XML through the proxy as well as in the report.

| Variable | Purpose and production default |
| --- | --- |
| `NUXT_SEA_SECRET` | Supply at least 32 characters for sessions, tickets and daily prices and events. Also serves as Nuxt’s signing secret unless you set `NUXT_APP_SECRET`. |
| `NUXT_DATABASE_PATH` | SQLite file, defaults to `data/ports.db`. |
| `NUXT_DATABASE_REQUIRE_PREPARED` | Set to `true` for a pre-migrated file. Missing files, empty or incompatible journals and unreadable tables fail health checks. Defaults to `false` for automatic creation and migration. |
| `NUXT_JOBS_ENABLE_FILE` | Optional path to a regular file. When configured, all four [scheduled tasks](../server/utils/jobs.ts) pause while it is absent. Leave unset for normal scheduling. |
| `NUXT_LEAK_RUNS_DIR` | Leak reports, defaults to `data/leak-runs`. |
| `NUXT_HARBOUR_OFFICE_CLOSED` | Set to `true` to stop new ports from opening. Existing ports stay open. |

For tests, leave prepared mode off and set either storage path to `:memory:`. Use `NUXT_SEA_SEED_DAY=YYYY-MM-DD` to repeat prices, events and rumours. Set `NUXT_SEA_EVENT` to `none` or pin a festival, storm or blockade with a value like `blockade:foamwell`.

## Container restrictions

Run as the image’s `node` user with one CPU, 512 MiB of memory and no swap. Keep the data volume writable by UID 1000. The game can run with these additional Docker options in Coolify.

```sh
--cap-drop=ALL --security-opt=no-new-privileges:true --pids-limit=128 --read-only --tmpfs=/tmp:rw,noexec,nosuid,nodev,size=32m
```

Check the effective settings on the new container after deployment. Verify a signed PNG and a stored report as well as health. Keep automatic and pull request deployments disabled. Use a disposable volume and independent secrets for testing changes from contributors.

## Starting with a fresh database

Supply `NUXT_SEA_SECRET` and mount the volume. With the default settings, the server creates and migrates the database on startup. The eight seeded ports come from [configuration](../server/data/sea.ts).

## Routine upgrades

1. Check for schema changes. Prepared mode requires all migrations to be applied before startup.
2. Drain requests and jobs, then stop the sole writer. Back up the database, SQLite sidecars and reports. Keep the matching image, settings and secret with the backup.
3. Start one instance. Check `/healthz` and verify the mount and open database. A different valid database can also pass the health check.
4. Verify the [public routes](proxy.md#verify-through-the-public-edge) and confirm that the next [scheduled report](isolation.md#which-checks-run-when) passes on the new build.

## Pause or roll back

If `NUXT_JOBS_ENABLE_FILE` is configured, leave the variable set and remove the file to pause new jobs. Active jobs and HTTP requests continue. Recreate the regular file to resume at the next scheduled run.

To roll back, stop new traffic, drain work and stop the writer. Preserve current writes and obtain approval before discarding any. Restore the matching image, settings, secret, database and reports together. Follow steps 3 and 4 of [Routine upgrades](#routine-upgrades) and verify the harbour office.
