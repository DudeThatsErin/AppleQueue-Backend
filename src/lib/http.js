// Response helpers + auth. Auth is one token for one install: there are no
// users here, so there is nothing to look up.

import { config } from './config.js';

const NO_STORE = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...NO_STORE, ...headers },
  });
}

export const ok = (body = {}) => json({ ok: true, ...body });
export const badRequest = (error) => json({ ok: false, error }, 400);
export const unauthorized = () => json({ ok: false, error: 'unauthorized' }, 401);
export const notFound = (error = 'not found') => json({ ok: false, error }, 404);
export const disabled = (what) => json({ ok: false, error: `${what} is not enabled on this deployment` }, 503);
export const tooMany = (error = 'slow down') => json({ ok: false, error }, 429);
export const upstream = (error) => json({ ok: false, error }, 502);

// Constant-time-ish comparison. Not a serious side-channel defence over the
// network, but free.
function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Returns null when the caller is authorised, or a Response to return as-is.
// Fails closed: an install with no APPLE_QUEUE_API_KEY set serves nothing.
export function requireAuth(request) {
  const expected = config().apiKey;
  if (!expected) {
    return json({ ok: false, error: 'APPLE_QUEUE_API_KEY is not set on this deployment' }, 503);
  }
  const header = request.headers.get('x-api-key');
  const query = new URL(request.url).searchParams.get('key');
  const presented = header || query || '';
  return sameSecret(presented, expected) ? null : unauthorized();
}

export async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

// Best-effort in-memory rate limit. A serverless deployment has many isolated
// instances, so this caps a single hot instance rather than global traffic --
// enough to stop a runaway loop burning a paid API, not a real quota system.
const buckets = new Map();

export function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now > bucket.reset) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count++;
  return true;
}
