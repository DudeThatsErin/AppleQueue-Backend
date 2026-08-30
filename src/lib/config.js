// Every knob Apple Queue has. Read once per request so a redeploy-free env
// change on the host takes effect without a code path caring.

function bool(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  return String(raw).trim().toLowerCase() !== 'false';
}

function str(name, fallback = '') {
  const raw = process.env[name];
  return raw === undefined || raw === '' ? fallback : String(raw).trim();
}

function num(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function config() {
  return {
    apiKey: str('APPLE_QUEUE_API_KEY'),

    modules: {
      notes: bool('ENABLE_NOTES', true),
      reminders: bool('ENABLE_REMINDERS', true),
      calendar: bool('ENABLE_CALENDAR', true),
    },

    defaults: {
      notesFolder: str('DEFAULT_NOTES_FOLDER', 'Notes'),
      reminderList: str('DEFAULT_REMINDER_LIST', 'Reminders'),
      calendar: str('DEFAULT_CALENDAR', 'Calendar'),
      inviteReminderList: str('CALENDAR_INVITE_REMINDER_LIST', 'Inbox'),
    },

    ai: {
      enabled: bool('AI_ENABLED', false),
      baseUrl: str('AI_BASE_URL').replace(/\/+$/, ''),
      model: str('AI_MODEL'),
      apiKey: str('AI_API_KEY'),
      timeoutMs: num('AI_TIMEOUT_MS', 60000),
    },

    places: {
      enabled: bool('PLACES_ENABLED', false),
      apiKey: str('GOOGLE_PLACES_API_KEY'),
    },

    storage: {
      // Set automatically when you attach a Vercel/Upstash Redis store.
      redisUrl: str('KV_REST_API_URL'),
      redisToken: str('KV_REST_API_TOKEN'),
      // Set automatically when you attach a Vercel Blob store.
      blobToken: str('BLOB_READ_WRITE_TOKEN'),
      // Self-hosted fallback.
      dataDir: str('DATA_DIR', './data'),
    },

    publicBaseUrl: str('PUBLIC_BASE_URL', process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : ''),
  };
}

// What the extension is allowed to see. No secrets, ever — this response
// travels to a browser extension, which is public code.
export function publicConfig() {
  const c = config();
  return {
    ok: true,
    version: 1,
    modules: c.modules,
    defaults: {
      notesFolder: c.modules.notes ? c.defaults.notesFolder : null,
      reminderList: c.modules.reminders ? c.defaults.reminderList : null,
      calendar: c.modules.calendar ? c.defaults.calendar : null,
    },
    features: {
      ai: c.ai.enabled && !!c.ai.baseUrl && !!c.ai.model,
      places: c.places.enabled && !!c.places.apiKey,
      attachments: c.modules.notes,
    },
  };
}
