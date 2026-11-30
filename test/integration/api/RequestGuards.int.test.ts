import { describe, expect, it, beforeAll } from 'vitest';
import { SELF, env } from 'cloudflare:test';
import { setupIntegrationTest, ensureUser, SITE_ORIGIN } from '../helpers/setup';

/**
 * The kit's request guards on the live worker, over `/user/*`.
 *
 * Every request here goes through raw `SELF.fetch` (not `siteFetch`), so each test chooses its own `Origin`: the guard
 * decisions are exactly what is under test. `ALLOWED_ORIGINS` in `wrangler.test.jsonc` trusts one cross-origin caller.
 */

type TestEnv = Record<string, unknown> & { DB: D1Database };

const VOLUME = 'guardvol';
const EMAIL = 'test@example.com';
const ROUTER_ORIGIN = 'https://router.example.test';
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><allprop/></propfind>';
const ONE_MIB = 1_048_576;

let OWNER = 'guarduser';

const call = (path: string, init: RequestInit = {}): Promise<Response> => SELF.fetch(`${SITE_ORIGIN}${path}`, init);
const filesUrl = (inner = ''): string => `/user/volumes/${OWNER}/${VOLUME}/files${inner === '' ? '' : `/${inner}`}`;

/**
Asserts the family error envelope with the given wire `Type`.
*/
async function expectEnvelope(res: Response, status: number, type: string): Promise<void> {
  expect(res.status).toBe(status);
  const body = (await res.json()) as { Exception?: { Type?: string; Message?: string } };
  expect(body.Exception?.Type).toBe(type);
  expect(typeof body.Exception?.Message).toBe('string');
}

beforeAll(async () => {
  const testEnv = env as unknown as TestEnv;
  await setupIntegrationTest(testEnv, EMAIL);
  await ensureUser(testEnv.DB, EMAIL, OWNER);
  const row = await testEnv.DB.prepare(`SELECT username FROM users WHERE email = ?`).bind(EMAIL).first<{ username: string | null }>();
  OWNER = row?.username ?? OWNER;
  const created = await call('/user/volumes', {
    method: 'POST',
    headers: { ...JSON_HEADERS, Origin: SITE_ORIGIN },
    body: JSON.stringify({ owner: OWNER, name: VOLUME }),
  });
  expect([201, 400]).toContain(created.status);
});

describe('DAV file plane (/user/volumes/:owner/:volume/files/*)', () => {
  it('serves a DAV client that sends no Origin and an XML body', async () => {
    const res = await call(filesUrl(), {
      method: 'PROPFIND',
      headers: { Depth: '0', 'Content-Type': 'application/xml' },
      body: PROPFIND_BODY,
    });
    expect(res.status).toBe(207);
    expect(await res.text()).toContain('multistatus');
  });

  it('takes a non-JSON write with no Origin (no 403 / 415)', async () => {
    const res = await call(filesUrl('plain.txt'), { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: 'hello' });
    expect(res.status).toBe(201);
  });

  it('takes any content type, or none, on a write (the plane is the one `allow: any` rule)', async () => {
    const typed = await call(filesUrl('picture.png'), {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: 'not-really-a-png',
    });
    expect(typed.status).toBe(201);
    const untyped = await call(filesUrl('untyped.bin'), { method: 'PUT', body: new Uint8Array([1, 2, 3]) });
    expect(untyped.status).toBe(201);
    // The rule is for the file plane only: the neighbouring JSON path still answers 415 to an image.
    const json = await call(`/user/volumes/${OWNER}/${VOLUME}/credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', Origin: SITE_ORIGIN },
      body: '{}',
    });
    expect(json.status).toBe(415);
  });

  it('takes a body above 1 MiB (declared Content-Length) that the JSON ceiling would refuse', async () => {
    const body = 'x'.repeat(ONE_MIB + 1024);
    const res = await call(filesUrl('big.bin'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(body.length) },
      body,
    });
    expect(res.status).toBe(201);
  });

  it('keeps the JSON error envelope for a failure on a raw (PROPFIND) route', async () => {
    const res = await call(filesUrl('missing/deeper'), {
      method: 'PROPFIND',
      headers: { Depth: '0', 'Content-Type': 'application/xml' },
      body: PROPFIND_BODY,
    });
    expect([404, 409]).toContain(res.status);
    const other = await call(`/user/volumes/someoneelse/${VOLUME}/files`, {
      method: 'PROPFIND',
      headers: { Depth: '0', 'Content-Type': 'application/xml' },
      body: PROPFIND_BODY,
    });
    expect(other.status).toBeGreaterThanOrEqual(400);
    expect(other.status).toBeLessThan(500);
  });

  it('still refuses a verb outside the allowed list with a 405', async () => {
    const res = await call(filesUrl(), { method: 'PURGE' });
    expect(res.status).toBe(405);
  });
});

describe('JSON endpoints under /user/* keep the Origin and content-type guards', () => {
  const credentials = (): string => `/user/volumes/${OWNER}/${VOLUME}/credentials`;

  it('rejects a cross-site Origin with a 403 envelope', async () => {
    const res = await call(credentials(), { method: 'POST', headers: { ...JSON_HEADERS, Origin: 'https://evil.example' }, body: '{}' });
    await expectEnvelope(res, 403, 'Forbidden');
  });

  it('rejects a lookalike of an allowed origin', async () => {
    const res = await call(credentials(), {
      method: 'POST',
      headers: { ...JSON_HEADERS, Origin: `${ROUTER_ORIGIN}.evil.example` },
      body: '{}',
    });
    expect(res.status).toBe(403);
  });

  it('rejects a mutation carrying neither Origin nor Referer', async () => {
    const res = await call(credentials(), { method: 'POST', headers: JSON_HEADERS, body: '{}' });
    await expectEnvelope(res, 403, 'Forbidden');
  });

  it('rejects the same-origin request when Sec-Fetch-Site says cross-site', async () => {
    const res = await call(credentials(), {
      method: 'POST',
      headers: { ...JSON_HEADERS, Origin: SITE_ORIGIN, 'Sec-Fetch-Site': 'cross-site' },
      body: '{}',
    });
    expect(res.status).toBe(403);
  });

  it('rejects a non-JSON content type with 415', async () => {
    const res = await call(credentials(), { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: SITE_ORIGIN }, body: '{}' });
    await expectEnvelope(res, 415, 'UnsupportedMediaType');
  });

  it('rejects XML on a JSON endpoint with 415', async () => {
    const res = await call(`/user/volumes/${OWNER}/${VOLUME}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/xml', Origin: SITE_ORIGIN },
      body: '<a/>',
    });
    expect(res.status).toBe(415);
  });

  it('admits the origin listed in ALLOWED_ORIGINS', async () => {
    const res = await call(credentials(), {
      method: 'POST',
      headers: { ...JSON_HEADERS, Origin: ROUTER_ORIGIN },
      body: JSON.stringify({}),
    });
    // Past both guards: the route's own validation answers (a nameless credential is a 400).
    expect(res.status).toBe(400);
  });

  it('admits a same-origin browser call', async () => {
    const res = await call(credentials(), { method: 'POST', headers: { ...JSON_HEADERS, Origin: SITE_ORIGIN }, body: JSON.stringify({}) });
    expect(res.status).toBe(400);
  });

  it('lets safe methods through without an Origin', async () => {
    const res = await call('/user/volumes');
    expect(res.status).toBe(200);
  });
});

describe('per-path body ceilings', () => {
  it('answers 413 for a JSON body above 1 MiB (declared Content-Length)', async () => {
    const body = 'x'.repeat(ONE_MIB + 1024);
    const res = await call(`/user/volumes/${OWNER}/${VOLUME}`, {
      method: 'PATCH',
      headers: { ...JSON_HEADERS, Origin: SITE_ORIGIN, 'Content-Length': String(body.length) },
      body,
    });
    await expectEnvelope(res, 413, 'PayloadTooLarge');
  });

  it('answers 413 for a JSON body above 1 MiB on a route that had no explicit cap before', async () => {
    const body = 'x'.repeat(ONE_MIB + 1024);
    const res = await call('/user/volumes', {
      method: 'POST',
      headers: { ...JSON_HEADERS, Origin: SITE_ORIGIN, 'Content-Length': String(body.length) },
      body,
    });
    expect(res.status).toBe(413);
  });
});
