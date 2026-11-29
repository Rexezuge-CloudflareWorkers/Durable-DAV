import type { Context, Next } from 'hono';
import { SUPPORT_METHODS } from '@durable-dav/webdav';
import type { ApiApp } from '@/types/ApiContext';

/**
 * Register `handler` for the WebDAV verbs on `path`; any other verb falls through to the next route.
 *
 * `app.on([...methods], path, …)` is what this used to be, and it is unavailable on the chanfana router that
 * `createApiApp` hands to `routes` ("chanfana only supports single method+path on hono.on").
 *
 * TODO(sdk): `createApiApp`'s `routes(app)` gives the chanfana proxy, whose `on()` rejects a method list, so a worker
 * with custom verbs (PROPFIND, MKCOL, LOCK, ...) cannot use it. Proposed fix: hand `routes` the raw Hono as a second
 * argument (`routes(app, hono)`), or document `app.all` + a method check as the pattern.
 */
function onDavMethods(app: ApiApp, path: string, handler: (c: Context) => Response | Promise<Response>): void {
  app.all(path, (c, next: Next) => (SUPPORT_METHODS.includes(c.req.method) ? handler(c as unknown as Context) : next()));
}

export { onDavMethods };
