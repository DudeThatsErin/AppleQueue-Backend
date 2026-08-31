export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { config, publicConfig } from '@/lib/config.js';
import { extensionZip } from '@/lib/extension.js';
import { json, requireAuth } from '@/lib/http.js';

function firstHeaderValue(value) {
  return value?.split(',')[0]?.trim() || '';
}

function publicOrigin(request) {
  const configured = config().publicBaseUrl;
  if (configured) return new URL(configured).origin;

  const host = firstHeaderValue(
    request.headers.get('x-forwarded-host') || request.headers.get('host'),
  );
  const protocol = firstHeaderValue(request.headers.get('x-forwarded-proto'))
    || new URL(request.url).protocol.replace(':', '');

  return host ? new URL(`${protocol}://${host}`).origin : new URL(request.url).origin;
}

export async function GET(request) {
  const auth = requireAuth(request);
  if (auth) return auth;

  try {
    const bytes = await extensionZip({
      ...publicConfig(),
      apiKey: config().apiKey,
      backendUrl: publicOrigin(request),
    });
    return new Response(bytes, {
      headers: {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="apple-queue-custom.zip"',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (error) {
    return json({ ok: false, error: error instanceof Error ? error.message : 'Extension build failed' }, 500);
  }
}
