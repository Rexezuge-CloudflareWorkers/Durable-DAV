import { AbstractEntrypointWorker, createLogger } from '@rexezuge/runtime';
import { DEFAULT_ALLOWED_METHODS } from '@rexezuge/http';
import { bodyLimitGuard, createApiApp } from '@rexezuge/http/hono';
import type { ApiApp as KitApiApp } from '@rexezuge/http/hono';
import { AppConfiguration } from '@durable-dav/backend-runtime/config';
import { SUPPORT_METHODS } from '@durable-dav/webdav';
import { MiddlewareHandlers, rateLimitHooks, scopeMiddleware } from '@/middleware';
import type { ApiApp, ApiEnv } from '@/types/ApiContext';
import { registerDavRoutes } from './routes/DavRoutes';
import { registerVolumeRoutes } from './routes/VolumeRoutes';
import { registerVolumeBrowserRoutes } from './routes/VolumeBrowserRoutes';
import { registerCredentialRoutes } from './routes/CredentialRoutes';
import { registerReplicationRoutes } from './routes/ReplicationRoutes';
import { registerUserProfileRoutes } from './routes/UserRoutes';
import { DEPRECATION_HEADERS, DEPRECATION_HTML } from './deprecationNotice';

/**
 * Request body ceiling for the whole worker: the DO device size.
 *
 * TODO(sdk): `hardening.maxBodyBytes` is one number for every path, defaulting to 1 MiB, but this worker takes JSON
 * (1 MiB, still capped by `BaseRoute.readJson`) and WebDAV `PUT`s up to `MAX_FILE_BYTES` (an env var, so not knowable
 * at construction). Proposed fix: accept `maxBodyBytes: number | ((c) => number)` or per-path rules.
 */
const MAX_REQUEST_BODY_BYTES = 5 * 1024 * 1024 * 1024;

/**
The ceiling for the JSON endpoints, which chanfana validates by reading the whole body.
*/
const MAX_JSON_BODY_BYTES = 1_048_576;

class DurableDavWorker extends AbstractEntrypointWorker {
  protected readonly app: KitApiApp<Env, ApiEnv['Variables']>;
  private configChecked = false;

  constructor() {
    super();

    this.app = createApiApp<Env, ApiEnv['Variables']>({
      logger: (env) => createLogger('api', 'Rexezuge-CloudflareWorkers/Durable-DAV', env),
      // `/user/*` JSON carries credentials and volumes; public volume reads stay cacheable.
      sensitivePaths: ['/user/'],
      hardening: {
        // The family's JSON verbs plus WebDAV's: a verb the catch-all route knows still gets its DAV-flavoured 405.
        methods: [...new Set([...DEFAULT_ALLOWED_METHODS, ...SUPPORT_METHODS])],
        maxBodyBytes: MAX_REQUEST_BODY_BYTES,
        // TODO(sdk): both guards take path patterns that can only include, and `/user/volumes/:owner/:volume/files/*`
        // is the session-authenticated browser DAV plane (XML bodies, cross-origin Router callers), so neither the
        // JSON content-type guard nor the Origin guard can cover the rest of `/user/*` without rejecting it. Off
        // here (as before the adoption); proposed fix: an `exclude` list on both policies.
        contentType: { paths: [] },
        origin: { paths: [] },
      },
      // Both limiter slots stay local; see `rateLimitHooks`.
      hooks: {
        beforeAuth: [
          scopeMiddleware,
          { path: '/user/me/username', handler: bodyLimitGuard(MAX_JSON_BODY_BYTES) },
          ...rateLimitHooks<ApiEnv>(),
        ],
      },
      auth: { '/user/*': MiddlewareHandlers.userAuthentication() },
      routes: (app) => {
        const routes = app as unknown as ApiApp;
        routes.get('/health', (c) => c.json({ ok: true, service: 'durable-dav' }));

        // The built-in web UI is soft-deprecated. The home page points at the
        // supported UI (Durable-DAV-Router); `/new`, `/settings` and the single
        // profile segment have no route at all and fall through to the 404.
        routes.get('/', (c) => {
          for (const [name, value] of Object.entries(DEPRECATION_HEADERS)) c.header(name, value);
          return c.html(DEPRECATION_HTML);
        });

        registerVolumeRoutes(routes);
        registerVolumeBrowserRoutes(routes);
        registerCredentialRoutes(routes);
        registerReplicationRoutes(routes);
        registerUserProfileRoutes(routes);

        // Volume paths always go to the DO. The SPA's HTML content negotiation is
        // gone, so a browser navigation to a collection gets the DO's own small
        // HTML listing while WebDAV clients keep the multistatus/file bodies.
        registerDavRoutes(routes);
      },
    });
  }

  protected async onRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Fail-fast configuration check, once per isolate. `AppConfiguration.validate`
    // documents itself as "call at worker startup"; it was never called, so a
    // typo like `MAX_FILE_BYTES=banana` silently became the 50 MB default in
    // production and only ever surfaced in a test.
    if (!this.configChecked) {
      this.configChecked = true;
      const logger = createLogger('config', 'Rexezuge-CloudflareWorkers/Durable-DAV', env);
      for (const warning of AppConfiguration.fromEnv(env).validate()) logger.warn(warning);
    }
    return this.app.fetch(request, env, ctx);
  }

  /**
   * The kit's default `onScheduled` forwards each tick to `CRON_TASKS`'s `global` instance.
   */
  protected cronTasksNamespace(env: Env): DurableObjectNamespace {
    return env.CRON_TASKS;
  }
}

export { DurableDavWorker };
