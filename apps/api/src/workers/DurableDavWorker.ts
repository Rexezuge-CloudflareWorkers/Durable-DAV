import { AbstractEntrypointWorker, createLogger } from '@rexezuge/runtime';
import { DEFAULT_ALLOWED_METHODS } from '@rexezuge/http';
import { createApiApp } from '@rexezuge/http/hono';
import type { ApiApp as KitApiApp } from '@rexezuge/http/hono';
import { AppConfiguration } from '@durable-dav/backend-runtime/config';
import { SUPPORT_METHODS } from '@durable-dav/webdav';
import { MiddlewareHandlers, RATE_LIMIT_DEFS, allowedOriginsFromEnv, scopeMiddleware } from '@/middleware';
import { DAV_FILES, isDavVolumePath } from './davFilesPlane';
import type { ApiApp, ApiEnv } from '@/types/ApiContext';
import { registerDavRoutes } from './routes/DavRoutes';
import { registerVolumeRoutes } from './routes/VolumeRoutes';
import { registerVolumeBrowserRoutes } from './routes/VolumeBrowserRoutes';
import { registerCredentialRoutes } from './routes/CredentialRoutes';
import { registerReplicationRoutes } from './routes/ReplicationRoutes';
import { registerUserProfileRoutes } from './routes/UserRoutes';
import { DEPRECATION_HEADERS, DEPRECATION_HTML } from './deprecationNotice';

/**
The ceiling for a WebDAV file body: the DO device size. Every other path is capped at 1 MiB.
*/
const MAX_REQUEST_BODY_BYTES = 5 * 1024 * 1024 * 1024;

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
        // JSON everywhere is capped at 1 MiB (chanfana reads the whole body); only the two DAV planes take file bytes.
        maxBodyBytes: {
          default: 1_048_576,
          paths: [
            { match: DAV_FILES, maxBytes: MAX_REQUEST_BODY_BYTES },
            { match: isDavVolumePath, maxBytes: MAX_REQUEST_BODY_BYTES },
          ],
        },
        // The DAV file plane carries XML and file bytes of any type (a `PUT` may be an image, an archive, or have no type
        // at all) and authenticates with DAV credentials, not ambient cookies, so neither CSRF guard applies to it. Its
        // content-type rule is the explicit `'any'`: the type check is skipped there and only there, while the body cap
        // and the method guard still apply. Every other `/user/*` path keeps JSON-only and the origin guard; a mutation
        // without Origin/Referer is rejected.
        contentType: { paths: ['/user/*'], allowByPath: [{ match: DAV_FILES, allow: 'any' }] },
        origin: { paths: ['/user/*'], exclude: [DAV_FILES], allowedOrigins: allowedOriginsFromEnv },
      },
      rateLimits: [...RATE_LIMIT_DEFS],
      hooks: { beforeAuth: [scopeMiddleware] },
      auth: { '/user/*': MiddlewareHandlers.userAuthentication() },
      routes: (app, kit) => {
        const { hono } = kit;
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
        registerVolumeBrowserRoutes(hono);
        registerCredentialRoutes(routes);
        registerReplicationRoutes(routes);
        registerUserProfileRoutes(kit);

        // Volume paths always go to the DO. The SPA's HTML content negotiation is
        // gone, so a browser navigation to a collection gets the DO's own small
        // HTML listing while WebDAV clients keep the multistatus/file bodies.
        registerDavRoutes(hono);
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
