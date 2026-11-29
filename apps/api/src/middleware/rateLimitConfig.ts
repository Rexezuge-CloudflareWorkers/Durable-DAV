import type { Hono } from 'hono';
import { RESERVED_NAMESPACE_NAMES } from '@durable-dav/shared';
import { rateLimitRule } from '@rexezuge/http/hono';
import type { RateLimitRule } from '@rexezuge/http/hono';

/**
A rule of the table: the kit's rule, with a fixed budget and the pre-authentication (IP) slot.
*/
type RateLimitDef = Omit<RateLimitRule<Env>, 'max' | 'key'> & { max: number; key: 'ip' };

/**
First path segment, lowercased, without the leading slash.
*/
function firstSegment(pathname: string): string {
  const rest = pathname.replace(/^\/+/, '');
  const slash = rest.indexOf('/');
  return (slash === -1 ? rest : rest.slice(0, slash)).toLowerCase();
}

/**
 * Table-driven rate-limit registry.
 *
 * All buckets stay per-isolate token buckets; cron/DOs remain the
 * cross-isolate backstop. Edit this table — not the worker — to tune limits. It is handed to
 * `createApiApp({ rateLimits })`; `key: 'ip'` keeps every bucket in the pre-authentication slot, as before.
 *
 * Two Hono matching facts drive the patterns below, both verified against the
 * pinned Hono version rather than assumed:
 *
 * - A trailing `/*` **also matches the bare path** (`/user/volumes/*` matches
 *   `/user/volumes`). Registering a root pattern *and* its sub-tree pattern
 *   therefore runs the same middleware twice per request and silently halves
 *   every effective limit. One pattern per bucket.
 * - `:param*` does **not** span `/`. `/:owner/:volume*` matches `/alice/photos`
 *   but not `/alice/photos/dir/f.txt`, so it left every real file operation
 *   unlimited. Sub-trees need an explicit `/*`.
 */
const RATE_LIMIT_DEFS: readonly RateLimitDef[] = [
  { path: '/user/volumes/*', windowMs: 60_000, max: 60, keyPrefix: 'volumes', key: 'ip' },
  { path: '/user/me/username', windowMs: 60_000, max: 10, keyPrefix: 'username-rename', key: 'ip' },
  { path: '/user/me', windowMs: 60_000, max: 120, keyPrefix: 'user-me', key: 'ip' },
  { path: '/users/*', windowMs: 60_000, max: 120, keyPrefix: 'public-users', key: 'ip' },
  {
    path: '/:owner/:volume/*',
    windowMs: 60_000,
    max: 600,
    keyPrefix: 'webdav',
    key: 'ip',
    // `user` is a reserved namespace name, so `/user/volumes/...` is an API
    // path, never a volume. Without this the WebDAV bucket double-charged it.
    exclude: [(pathname: string) => RESERVED_NAMESPACE_NAMES.has(firstSegment(pathname))],
  },
];

/**
 * Mount the table on a bare Hono app. The worker passes `RATE_LIMIT_DEFS` to `createApiApp` instead; this is the seam
 * the route-layer tests use to exercise the same rules without building the worker.
 */
function registerRateLimits<V extends object>(app: Hono<{ Bindings: Env; Variables: V }>): void {
  for (const rule of RATE_LIMIT_DEFS) app.use(rule.path, rateLimitRule<Env>(rule) as never);
}

export { RATE_LIMIT_DEFS, registerRateLimits };
export type { RateLimitDef };
