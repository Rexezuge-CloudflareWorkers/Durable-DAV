import { RESERVED_NAMESPACE_NAMES } from '@durable-dav/shared';

/**
 * The browser-session DAV file plane: `/user/volumes/:owner/:volume/files` and everything under it.
 *
 * Anchored and as narrow as the two routes in `VolumeBrowserRoutes` (`.../files` and `.../files/*`); the other
 * `/user/volumes/...` paths are JSON and keep every guard. The plane carries XML and file bytes, is authenticated by DAV
 * credentials rather than ambient cookies (so CSRF does not apply), so it takes any content type (`allowByPath` with
 * `allow: 'any'`, the body cap still applies) and is excluded from the origin guard for exactly that reason.
 */
const DAV_FILES: RegExp = /^\/user\/volumes\/[^/]+\/[^/]+\/files(?:\/.*)?$/;

/**
 * The public WebDAV plane `/:owner/:volume[/*]`: two or more segments whose first is not a reserved namespace (`user`,
 * `users`, ...). It takes file bodies too, so it shares the large body ceiling; the CSRF guards never cover it (they
 * only guard `/user/*`).
 */
function isDavVolumePath(pathname: string): boolean {
  const segments = pathname.split('/').filter((segment) => segment !== '');
  const first = segments[0]?.toLowerCase() ?? '';
  return segments.length >= 2 && !RESERVED_NAMESPACE_NAMES.has(first);
}

export { DAV_FILES, isDavVolumePath };
