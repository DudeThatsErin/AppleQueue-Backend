export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

import { callAiProvider } from '@/lib/appleQueueAi.js';
import { config } from '@/lib/config.js';
import { badRequest, disabled, json, rateLimit, readJson, requireAuth, tooMany, upstream } from '@/lib/http.js';

const MAX_TEXT_LENGTH = 4000;

function parseJsonObject(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) return JSON.parse(cleaned.slice(first, last + 1));
    throw new Error('AI did not return valid JSON');
  }
}

function cleanString(value, max = 4000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function stringArray(value) {
  return Array.isArray(value)
    ? value.filter((entry) => typeof entry === 'string' && entry.trim()).map((entry) => entry.trim()).slice(0, 50)
    : [];
}

export async function POST(request) {
  const auth = requireAuth(request);
  if (auth) return auth;
  if (!config().ai.enabled) return disabled('AI parsing');
  if (!rateLimit('ai', 20, 60_000)) return tooMany('too many AI requests; try again in a minute');

  const body = await readJson(request);
  if (!body) return badRequest('expected a JSON object body');

  const text = cleanString(body.text, MAX_TEXT_LENGTH);
  if (!text) return badRequest('text is required');
  if (!body.ai || typeof body.ai !== 'object' || Array.isArray(body.ai)) {
    return badRequest('AI configuration is required');
  }

  const pinnedType = ['note', 'reminder', 'event'].includes(body.type) ? body.type : '';
  const now = cleanString(body.now, 32);
  const folders = stringArray(body.folders);
  const lists = stringArray(body.lists);
  const calendars = stringArray(body.calendars);

  const systemPrompt = `You convert natural-language capture text into Apple Queue JSON.
Return ONLY one valid JSON object and no markdown fences.
Current local date/time: ${now || 'unknown'}.
${pinnedType ? `The user explicitly selected type=${pinnedType}; you MUST keep that type.` : 'Choose type from note, reminder, or event.'}
Defaults: folders=${JSON.stringify(folders)}, reminder lists=${JSON.stringify(lists)}, calendars=${JSON.stringify(calendars)}.

Return this shape:
{"type":"note|reminder|event","title":"short title","body":"optional markdown notes","container":"folder/list/calendar name","dueDate":"YYYY-MM-DDTHH:mm or empty","startDate":"YYYY-MM-DDTHH:mm or empty","endDate":"YYYY-MM-DDTHH:mm or empty","priority":"none|low|medium|high","allDay":false,"location":"address or video-call URL or empty","url":"separate related/event URL or empty","invitees":[]}

Rules:
- Resolve relative dates like tomorrow/friday against the supplied local date/time.
- For reminders, use dueDate and container as the reminder list.
- For events, use startDate/endDate and container as the calendar. If duration is unspecified, use a one-hour end time.
- For notes, use container as the Notes folder and leave scheduling fields empty.
- Keep URLs out of body when they belong in the dedicated url field.
- invitees must be an array of names.
- Never invent a location, URL, invitee, or date the user did not imply, except a reasonable event end time.`;

  const startedAt = Date.now();
  try {
    const raw = await callAiProvider(body.ai, systemPrompt, text);
    const parsed = parseJsonObject(raw);
    const type = pinnedType || (['note', 'reminder', 'event'].includes(parsed.type) ? parsed.type : 'note');
    const defaults = type === 'note' ? folders : type === 'reminder' ? lists : calendars;
    const capture = {
      type,
      title: cleanString(parsed.title, 200) || text.slice(0, 80),
      body: cleanString(parsed.body),
      container: cleanString(parsed.container, 200) || cleanString(defaults[0], 200),
      dueDate: cleanString(parsed.dueDate, 32),
      startDate: cleanString(parsed.startDate, 32),
      endDate: cleanString(parsed.endDate, 32),
      priority: ['none', 'low', 'medium', 'high'].includes(parsed.priority) ? parsed.priority : 'none',
      allDay: parsed.allDay === true,
      location: cleanString(parsed.location, 500),
      url: cleanString(parsed.url, 2048),
      invitees: stringArray(parsed.invitees),
    };
    return json({
      ok: true,
      capture,
      provider: cleanString(body.ai.provider, 20),
      model: cleanString(body.ai.model, 200),
      ms: Date.now() - startedAt,
    });
  } catch (error) {
    return upstream(error instanceof Error ? error.message : 'AI parse failed');
  }
}

export async function GET(request) {
  const auth = requireAuth(request);
  if (auth) return auth;
  return json({ ok: true, enabled: config().ai.enabled, mode: 'browser-configured' });
}
