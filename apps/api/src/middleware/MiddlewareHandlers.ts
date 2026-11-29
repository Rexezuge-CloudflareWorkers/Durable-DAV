import type { Context, Next } from 'hono';
import { Tokens } from '@durable-dav/backend-services/composition';
import type { AccessIdentityContext } from '@durable-dav/backend-services/auth';
import { UnauthorizedError, ForbiddenError, DefaultInternalServerError } from '@rexezuge/errors';
import { createLogger } from '@rexezuge/runtime';
import type { ApiEnv } from '../types/ApiContext';
import { BaseRoute } from '../endpoints/IBaseRoute';

type RequestContext = Context<ApiEnv>;

const logger = createLogger('auth', 'Rexezuge-CloudflareWorkers/Durable-DAV');

function getScope(c: RequestContext): ReturnType<typeof BaseRoute.getScope> {
  return BaseRoute.getScope(c);
}

/**
 * Authenticate, provision if new, and return the caller's account.
 *
 * One resolution per request, reused by `userAuthentication` and `requireUser`:
 * `UserService.upsertUser` resolves the address through the `user_emails`
 * registry, so a user who has changed their address lands on their existing
 * account instead of being provisioned a second, empty one.
 */
async function authenticateUserIdentity(c: RequestContext): Promise<{ email: string; userId: string | null }> {
  const scope = getScope(c);
  const email = await scope
    .get(Tokens.AccessAuthService)
    .getAuthenticatedUserEmail(c.req.raw, c.executionCtx as unknown as AccessIdentityContext);
  const account = await scope.get(Tokens.UserService).upsertUser(email);
  return { email, userId: account.id };
}

async function userAuthenticationHandler(c: RequestContext, next: Next): Promise<Response | void> {
  let identity: { email: string; userId: string | null };
  // Only authentication is inside the `try`: a handler's own failure must reach the app's error boundary instead of
  // being reported as a failed sign-in (it was, and a `ForbiddenError` thrown by a route answered as an auth 403).
  try {
    identity = await authenticateUserIdentity(c);
  } catch (error: unknown) {
    const status = error instanceof UnauthorizedError ? 401 : error instanceof ForbiddenError ? 403 : 500;
    if (status === 500) {
      logger.error('userAuthentication failed', error);
      return c.json(
        {
          Exception: {
            Type: DefaultInternalServerError.type,
            Message: DefaultInternalServerError.message,
          },
        },
        500,
      );
    }
    const type = error instanceof ForbiddenError ? 'Forbidden' : 'Unauthorized';
    const message = error instanceof Error ? error.message : 'Unauthorized';
    return c.json({ Exception: { Type: type, Message: message } }, status as 401);
  }
  c.set('AuthenticatedUserEmailAddress', identity.email);
  if (identity.userId !== null) c.set('AuthenticatedUserId', identity.userId);
  await next();
}

class MiddlewareHandlers {
  public static userAuthentication(): (c: RequestContext, next: Next) => Promise<Response | void> {
    return userAuthenticationHandler;
  }
}

export { MiddlewareHandlers };
export type { RequestContext };
