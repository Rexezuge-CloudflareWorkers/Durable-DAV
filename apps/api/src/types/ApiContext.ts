import type { Context, Hono } from 'hono';
import type { FamilyEnv } from '@rexezuge/http/hono';

/**
 * The single Hono context type for this worker.
 *
 * Why one declaration: the same type was previously re-declared under eight
 * different names across the route files (`HonoContext`, `RequestContext` ×2,
 * `App` ×3, `CredentialApp`, `UserApp`, `AppRouter`). Eight spellings of one
 * type is what forced the 25 `as never` casts at the `BaseRoute.getScope` and
 * `davAuthForVolume` call sites — a hand-rolled partial "DavContext" interface
 * that omitted `get`/`set`/`arrayBuffer` could not satisfy them.
 */
/**
The app's variables: the kit's request id and logger, plus the authenticated identity `/user/*` sets.
*/
export type ApiEnv = FamilyEnv<
  Env,
  {
    AuthenticatedUserEmailAddress: string;
    AuthenticatedUserId?: string;
  }
>;

export type ApiContext = Context<ApiEnv>;

export type ApiApp = Hono<ApiEnv>;
