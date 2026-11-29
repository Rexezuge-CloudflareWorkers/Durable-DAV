import { createLogger } from '@rexezuge/runtime';

/**
 * Cross-origin callers trusted to make `/user/*` mutations, from the `ALLOWED_ORIGINS` var.
 *
 * Comma-separated, exact origins (`https://router.example.com`), nothing else. No wildcards, no paths, no
 * credentials, no plain `http` outside loopback. An entry that fails validation is dropped (and logged), never
 * widened: a typo must make the guard stricter, not looser. The worker's own origin is always trusted by the kit.
 */
function parseAllowedOrigins(raw: string | undefined): { origins: string[]; rejected: string[] } {
  const origins: string[] = [];
  const rejected: string[] = [];
  for (const entry of (raw ?? '').split(',')) {
    const candidate = entry.trim();
    if (candidate === '') continue;
    const origin = exactOrigin(candidate);
    if (origin === null) rejected.push(candidate);
    else if (!origins.includes(origin)) origins.push(origin);
  }
  return { origins, rejected };
}

function exactOrigin(candidate: string): string | null {
  if (candidate.includes('*')) return null;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) return null;
  // Exactly `scheme://host[:port]`: `URL.origin` drops a path, query, fragment and userinfo, so a difference means the entry had one.
  return url.origin === candidate ? url.origin : null;
}

/**
 * `hardening.origin.allowedOrigins` resolver. Logs rejected entries (the entry text only; it is configuration, not
 * request data).
 */
function allowedOriginsFromEnv(env: Env): string[] {
  const { origins, rejected } = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  if (rejected.length > 0) {
    createLogger('config', 'Rexezuge-CloudflareWorkers/Durable-DAV', env).warn(
      `ALLOWED_ORIGINS: ignored ${String(rejected.length)} invalid entr${rejected.length === 1 ? 'y' : 'ies'} (exact https origins only): ${rejected.join(', ')}`,
    );
  }
  return origins;
}

export { parseAllowedOrigins, allowedOriginsFromEnv };
