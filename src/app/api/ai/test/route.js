export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

import { callAiProvider } from '@/lib/appleQueueAi.js';
import { config } from '@/lib/config.js';
import { badRequest, disabled, json, rateLimit, readJson, requireAuth, tooMany, upstream } from '@/lib/http.js';

export async function POST(request) {
  const auth = requireAuth(request);
  if (auth) return auth;
  if (!config().ai.enabled) return disabled('AI parsing');
  if (!rateLimit('ai-test', 10, 60_000)) return tooMany('too many AI tests; try again in a minute');

  const body = await readJson(request);
  if (!body?.ai || typeof body.ai !== 'object' || Array.isArray(body.ai)) {
    return badRequest('AI configuration is required');
  }

  try {
    const reply = await callAiProvider(
      body.ai,
      'You are a connection test. Follow the user instruction exactly.',
      'Reply with exactly: OK'
    );
    if (!/\bOK\b/i.test(reply)) {
      return upstream(`Provider responded, but the test response was unexpected: ${reply.slice(0, 160)}`);
    }
    return json({ ok: true, provider: body.ai.provider, model: body.ai.model });
  } catch (error) {
    return upstream(error instanceof Error ? error.message : 'AI connection failed');
  }
}
