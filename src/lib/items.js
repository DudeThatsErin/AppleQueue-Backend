// Request body -> queue item. Every field is validated here so no route has to
// trust what the extension sent.

import { config } from './config.js';

const PRIORITIES = new Set(['none', 'low', 'medium', 'high']);

function text(value, max, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : fallback;
}

function isoDate(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
}

function stringList(value, max, maxLen) {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const out = [];
  for (const entry of raw) {
    const v = text(entry, maxLen);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

function attachments(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).reduce((acc, a) => {
    if (!a || typeof a !== 'object') return acc;
    const url = text(a.url, 2048);
    if (!url) return acc;
    acc.push({
      name: text(a.name, 200, 'file'),
      url,
      mimeType: text(a.mimeType, 100, 'application/octet-stream'),
    });
    return acc;
  }, []);
}

export function buildNote(body) {
  const title = text(body.title, 500);
  if (!title) return { error: 'title is required' };
  const d = config().defaults;
  return {
    item: {
      id: crypto.randomUUID(),
      title,
      body: text(body.body, 100000),
      folder: text(body.folder, 200, d.notesFolder),
      createdAt: new Date().toISOString(),
      attachments: attachments(body.attachments),
    },
  };
}

export function buildReminder(body) {
  const title = text(body.title, 500);
  if (!title) return { error: 'title is required' };
  const d = config().defaults;
  const priority = text(body.priority, 10, 'none');
  return {
    item: {
      id: crypto.randomUUID(),
      title,
      notes: text(body.notes, 20000),
      list: text(body.list, 200, d.reminderList),
      url: text(body.url, 2048),
      dueDate: isoDate(body.dueDate),
      priority: PRIORITIES.has(priority) ? priority : 'none',
      attachments: attachments(body.attachments).filter((attachment) =>
        attachment.mimeType.toLowerCase().startsWith('image/')
      ),
      createdAt: new Date().toISOString(),
    },
  };
}

export function buildEvent(body) {
  const title = text(body.title, 500);
  if (!title) return { error: 'title is required' };

  const startDate = isoDate(body.startDate);
  if (!startDate) return { error: 'startDate is required and must be a valid date' };

  let endDate = isoDate(body.endDate);
  if (!endDate) return { error: 'endDate is required and must be a valid date' };
  if (new Date(endDate) < new Date(startDate)) return { error: 'endDate must not precede startDate' };

  const alerts = (Array.isArray(body.alerts) ? body.alerts : [])
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 40320)
    .map((n) => Math.round(n));

  const d = config().defaults;
  return {
    item: {
      id: crypto.randomUUID(),
      title,
      notes: text(body.notes, 20000),
      calendar: text(body.calendar, 200, d.calendar),
      startDate,
      endDate,
      allDay: body.allDay === true,
      location: text(body.location, 500),
      url: text(body.url, 2048),
      invitees: stringList(body.invitees, 50, 200),
      alerts: [...new Set(alerts)].sort((a, b) => a - b),
      createdAt: new Date().toISOString(),
    },
  };
}

// Shortcuts can't send calendar invitations, so an event with invitees also
// queues a nudge to the configured Reminders list 24h before it starts.
export function inviteReminder(event) {
  if (!event.invitees.length) return null;
  const due = new Date(new Date(event.startDate).getTime() - 24 * 60 * 60 * 1000);
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    title: `Invite ${event.invitees.join(', ')} to "${event.title}"`,
    notes: `Apple Queue can't send invitations. Invite them from Calendar.\n\nEvent: ${event.title}\nStarts: ${event.startDate}`,
    list: config().defaults.inviteReminderList,
    url: event.url || '',
    dueDate: (due > now ? due : now).toISOString(),
    priority: 'medium',
    createdAt: now.toISOString(),
  };
}

export function idList(value) {
  if (!Array.isArray(value)) return null;
  const ids = value.filter((v) => typeof v === 'string' && v.length > 0 && v.length <= 100).slice(0, 500);
  return ids.length ? ids : null;
}
