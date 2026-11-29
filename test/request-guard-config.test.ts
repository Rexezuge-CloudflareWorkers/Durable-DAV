import { describe, expect, it } from 'vitest';
import { parseAllowedOrigins } from '../apps/api/src/middleware/allowedOrigins';
import { DAV_FILES, isDavVolumePath } from '../apps/api/src/workers/davFilesPlane';

describe('parseAllowedOrigins', () => {
  it('is empty when unset or blank (only the Worker own origin is trusted)', () => {
    expect(parseAllowedOrigins(undefined)).toEqual({ origins: [], rejected: [] });
    expect(parseAllowedOrigins(' , ')).toEqual({ origins: [], rejected: [] });
  });

  it('keeps exact https origins, trimmed and de-duplicated', () => {
    const parsed = parseAllowedOrigins(' https://router.example.com , https://router.example.com,https://b.example.com:8443 ');
    expect(parsed.origins).toEqual(['https://router.example.com', 'https://b.example.com:8443']);
    expect(parsed.rejected).toEqual([]);
  });

  it('allows plain http only for loopback', () => {
    expect(parseAllowedOrigins('http://localhost:5173,http://127.0.0.1:8787').origins).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:8787',
    ]);
    expect(parseAllowedOrigins('http://router.example.com').rejected).toEqual(['http://router.example.com']);
  });

  it.each([
    '*',
    'https://*.example.com',
    'https://router.example.com/',
    'https://router.example.com/path',
    'https://u:p@example.com',
    'router.example.com',
    'null',
    'javascript:alert(1)',
  ])('drops %s instead of widening the list', (entry) => {
    expect(parseAllowedOrigins(entry)).toEqual({ origins: [], rejected: [entry] });
  });
});

describe('DAV file plane matchers', () => {
  it.each(['/user/volumes/alice/photos/files', '/user/volumes/alice/photos/files/', '/user/volumes/alice/photos/files/a/b.txt'])(
    'DAV_FILES matches %s',
    (path) => {
      expect(DAV_FILES.test(path)).toBe(true);
    },
  );

  it.each([
    '/user/volumes',
    '/user/volumes/alice/photos',
    '/user/volumes/alice/photos/credentials',
    '/user/volumes/alice/photos/filesystem',
    '/user/volumes/alice/photos/x/files/a',
    '/user/me',
    '/prefix/user/volumes/alice/photos/files/a',
  ])('DAV_FILES does not match %s', (path) => {
    expect(DAV_FILES.test(path)).toBe(false);
  });

  it('isDavVolumePath covers /:owner/:volume[/*] but not reserved namespaces or single segments', () => {
    expect(isDavVolumePath('/alice/photos')).toBe(true);
    expect(isDavVolumePath('/alice/photos/dir/f.txt')).toBe(true);
    expect(isDavVolumePath('/user/volumes/alice/photos/credentials')).toBe(false);
    expect(isDavVolumePath('/User/me')).toBe(false);
    expect(isDavVolumePath('/health')).toBe(false);
    expect(isDavVolumePath('/')).toBe(false);
  });
});
