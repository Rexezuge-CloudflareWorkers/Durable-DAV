# Durable-DAV — Runtime And Configuration

Scope: Wrangler bindings, build output, env vars. Parent index: `../../../AGENTS.md`.

- Root `@durable-dav/monorepo`, pnpm workspaces (`apps/*`, `packages/*`).
- `apps/web/vite.config.ts` proxies `/user` → `http://localhost:8787` in dev; `closeBundle` embeds `dist/index.html` into `apps/api/src/generated/spa-shell.ts` (`SPA_HTML`) on build.
- `apps/api/wrangler.template.jsonc` is the config template — copy to `wrangler.jsonc` per deployer; no committed `wrangler.jsonc`. The template deliberately ships **no** `DEV_AUTH_EMAIL`/`DEMO_MODE`: either one authenticates every unauthenticated request as a fixed identity, and `validate()` warns if one is present with `ENVIRONMENT=production`. Local `wrangler.jsonc` sets `DEV_AUTH_EMAIL=test@example.com`.
- The Worker no longer serves the SPA: `GET /` is a standalone deprecation notice pointing at the Durable-DAV-Router repository (`apps/api/src/workers/deprecationNotice.ts`), `/new`, `/settings`, `/:username` 404, and `/:owner/:volume` always forwards to the DO (a browser navigation to a collection gets the DO's own HTML listing). The `apps/web` build and `SPA_HTML` artifact are retained but unused by the worker; Durable-DAV-Router is the only supported web UI, proxied to these APIs.
- Bindings: D1 `DB`, KV `CACHE` (single namespace, fail-soft via `KvCache`; DAV read paths in `apps/api/src/workers/routes/DavReadCache.ts`: `davProp` PROPFIND 120s + `davFile` GET bodies ≤10MiB binary 300s + `davMeta` volume list/detail 60s, invalidated on write), DOs `DAV_VOLUME` (`DavVolumeWorker`, `getByName(normalizeVolumeKey)` lowercased `owner/volume`, device size from `DO_DEVICE_BYTES`) / `CRON_TASKS` (`CronTasksWorker`, `idFromName('global')`), cron `*/10 * * * *`; no R2/Queues/AI bindings.

## Required vars (no defaults)

`POLICY_AUD`, `TEAM_DOMAIN` — Cloudflare Access JWT verification (`AccessAuthService`). No default; requests fail without them (except `DEMO_MODE`/`DEV_AUTH_EMAIL` bypass).

## Local-only (no default, not in `ConfigurationDefaults.ts`)

`DEV_AUTH_EMAIL` — bypasses Cloudflare Access locally. `DEMO_MODE` — authenticates every request as `DEMO_USER_EMAIL`, falling back to the `demo@example.com` constant when that is unset or malformed. Both are read through `AppConfiguration` (`getDevAuthEmail`/`getDemoUserEmail`), not off `env` directly, so the empty-string-means-unset rule lives in one place.

## Optional vars (defaults in `ConfigurationDefaults.ts`)

| Group  | Vars (default)                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App    | `DEBUG_MODE` (`false`), `SITE_URL` (`""`), `LOG_LEVEL` (`"info"`), `ALLOWED_ORIGINS` (`""`)                                                                                                                                                                                                                                                                                                                          |
| Limits | `MAX_VOLUMES_PER_USER` (`100`), `MAX_CREDENTIALS_PER_VOLUME` (`10`), `DEFAULT_CREDENTIAL_EXPIRY_DAYS` (`365`), `MAX_CREDENTIAL_EXPIRY_DAYS` (`365`), `MAX_FILE_BYTES` (`52428800`), `DO_DEVICE_BYTES` (`5368709120`), `DAV_CACHE_TTL_SECONDS` (`300`, front read-cache TTL — actually wired via `contentTtls`; the PROPFIND cache is derived as `ttl/2.5`. Legacy `GIT_CACHE_TTL_SECONDS` still honored as fallback) |

`ALLOWED_ORIGINS` — comma-separated exact origins (`https://router.example.com`; no wildcards, paths, or non-loopback `http`; invalid entries are dropped and logged, never widened) trusted by the Origin guard (`middleware/allowedOrigins.ts`). The guard covers all of `/user/*` except the DAV file plane (`/user/volumes/:owner/:volume/files[/*]`, `workers/davFilesPlane.ts`), and the content-type guard (415) has the same single exclusion; a mutation with neither `Origin` nor `Referer` is rejected. Durable-DAV-Router reaches this Worker by plain `fetch` to the registered backend URL (not a service binding) with the caller's Access JWT/Cookie and no `Origin`, so its `/user/*` mutations need the Router to send `Origin: <router origin>` and that origin listed here; its safe-method calls (GET) and DAV plane are unaffected. Body ceilings: 1 MiB everywhere, `DO_DEVICE_BYTES`-sized on the two DAV planes only.

Add new env vars in the owning `Configuration*` section (defaults + typed getter), surface it on `AppConfiguration`, and add a `validate()` case if it is numeric or security-relevant. `AppConfiguration.validate()` runs once per isolate at worker startup and logs every warning — never call it per-request.

## Dependency injection (`packages/backend-runtime/src/di/` + `config/`)

- `AppConfiguration` — injectable instance view over env parsing (thin facade over the limit/auth/dav sections, one method per setting, incl. `getMaxFileBytes`/`getDoDeviceBytes`/`getDavCacheTtlSeconds`). Prefer injecting `AppConfiguration`; mock via constructor deps.
- `Container` — minimal Factory + Singleton DI (`bind`/`bindValue`/`has`/`get`). `createRequestScope(env)` in `backend-services/composition` is the standard composition root (table-driven lazy DAO wiring + single `DavPermissionService` binding; `scope.get(Tokens.X)`). `scopeMiddleware` installs a single scope per request (`getScope(c)`; `getRequestScope` fallback creates a fresh scope for helpers/tests).
- Helpers: `memoizeAsync` (composition-root memoization; rejections are never cached so transient D1 failures retry — private to `serviceBindings/daoBindings.ts`), `setRequestScope/getRequestScope` (request plumbing), `asScopedContext` (single audited Hono→`ScopedContext` adapter — call sites must use it instead of `c as never`).
