// Queue persistence.
//
// Two backends, chosen by environment rather than by code variant:
//   * Redis (Upstash REST) when KV_REST_API_URL/TOKEN are present -- the only
//     option that works on serverless, where the filesystem is disposable.
//   * A JSON file under DATA_DIR otherwise, for self-hosting.
//
// Items are small and short-lived (created, read once, acknowledged), so a
// key-value store is a better fit here than a relational database.

import { config } from './config.js';

const KEYS = {
  notes: 'apple-queue:notes',
  reminders: 'apple-queue:reminders',
  calendar: 'apple-queue:calendar',
};

const FILES = {
  notes: 'apple-notes-queue.json',
  reminders: 'reminders-queue.json',
  calendar: 'calendar-queue.json',
};

function redisConfigured() {
  const s = config().storage;
  return !!(s.redisUrl && s.redisToken);
}

export function storageMode() {
  return redisConfigured() ? 'redis' : 'filesystem';
}

// ---- Redis (Upstash REST) --------------------------------------------------

async function redis(command) {
  const { redisUrl, redisToken } = config().storage;
  const res = await fetch(redisUrl, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${redisToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(command),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`redis ${res.status}: ${await res.text()}`);
  const data = await res.json();
  if (data.error) throw new Error(`redis: ${data.error}`);
  return data.result;
}

async function redisRead(kind) {
  const raw = await redis(['GET', KEYS[kind]]);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function redisWrite(kind, items) {
  await redis(['SET', KEYS[kind], JSON.stringify(items)]);
}

// ---- filesystem -----------------------------------------------------------

async function fsPath(kind) {
  const path = await import('node:path');
  return path.join(config().storage.dataDir, FILES[kind]);
}

async function fsRead(kind) {
  const fs = await import('node:fs/promises');
  try {
    const parsed = JSON.parse(await fs.readFile(await fsPath(kind), 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function fsWrite(kind, items) {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const file = await fsPath(kind);
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Write-then-rename so a crash mid-write can't truncate the queue.
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items, null, 2), 'utf8');
  await fs.rename(tmp, file);
}

// ---- public API -----------------------------------------------------------

export async function list(kind) {
  return redisConfigured() ? redisRead(kind) : fsRead(kind);
}

export async function add(kind, item) {
  const items = await list(kind);
  items.push(item);
  if (redisConfigured()) await redisWrite(kind, items);
  else await fsWrite(kind, items);
  return item;
}

// Returns how many were actually removed, so /ack can report honestly.
export async function remove(kind, ids) {
  const wanted = new Set(ids);
  const items = await list(kind);
  const kept = items.filter((item) => !wanted.has(item.id));
  const removed = items.length - kept.length;
  if (removed > 0) {
    if (redisConfigured()) await redisWrite(kind, kept);
    else await fsWrite(kind, kept);
  }
  return removed;
}
