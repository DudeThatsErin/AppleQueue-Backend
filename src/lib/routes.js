// The three queues behave identically apart from their item shape, so the
// handlers are generated rather than copy-pasted three times.

import { config } from './config.js';
import { add, list, remove } from './store.js';
import { buildEvent, buildNote, buildReminder, idList, inviteReminder } from './items.js';
import { badRequest, disabled, ok, readJson, requireAuth } from './http.js';

const KINDS = {
  notes: { module: 'notes', label: 'Notes', plural: 'notes', build: buildNote, single: 'note' },
  reminders: { module: 'reminders', label: 'Reminders', plural: 'reminders', build: buildReminder, single: 'reminder' },
  calendar: { module: 'calendar', label: 'Calendar', plural: 'events', build: buildEvent, single: 'event' },
};

function guard(request, kind) {
  const auth = requireAuth(request);
  if (auth) return auth;
  if (!config().modules[KINDS[kind].module]) return disabled(KINDS[kind].label);
  return null;
}

export function queueRoutes(kind) {
  const spec = KINDS[kind];

  return {
    // Queue a new item.
    async POST(request) {
      const blocked = guard(request, kind);
      if (blocked) return blocked;

      const body = await readJson(request);
      if (!body) return badRequest('expected a JSON object body');

      const built = spec.build(body);
      if (built.error) return badRequest(built.error);

      await add(kind, built.item);

      const response = { [spec.single]: built.item };

      if (kind === 'calendar') {
        const nudge = inviteReminder(built.item);
        if (nudge) {
          if (config().modules.reminders) {
            await add('reminders', nudge);
            response.inviteReminder = nudge;
          } else {
            response.warning = 'invitees were recorded, but the Reminders module is off so no nudge was queued';
          }
        }
      }

      return ok(response);
    },

    // The extension's queue view.
    async GET(request) {
      const blocked = guard(request, kind);
      if (blocked) return blocked;
      return ok({ [spec.plural]: await list(kind) });
    },

    // Discard without creating.
    async DELETE(request) {
      const blocked = guard(request, kind);
      if (blocked) return blocked;
      const body = await readJson(request);
      const ids = body && idList(body.ids);
      if (!ids) return badRequest('expected { "ids": ["..."] }');
      return ok({ removed: await remove(kind, ids) });
    },
  };
}

// What the Shortcut fetches. Deliberately non-destructive: the same items come
// back until they're acknowledged, so a Shortcut that dies halfway through
// doesn't silently lose a capture.
export function pendingRoute(kind) {
  const spec = KINDS[kind];
  return async function GET(request) {
    const blocked = guard(request, kind);
    if (blocked) return blocked;
    return ok({ [spec.plural]: await list(kind) });
  };
}

// The other half of that contract -- without this call, every item is created
// again on the next run.
export function ackRoute(kind) {
  return async function POST(request) {
    const blocked = guard(request, kind);
    if (blocked) return blocked;
    const body = await readJson(request);
    const ids = body && idList(body.ids);
    if (!ids) return badRequest('expected { "ids": ["..."] }');
    return ok({ removed: await remove(kind, ids) });
  };
}
