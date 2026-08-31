// Attachment storage. Vercel Blob when a token is present, local filesystem
// otherwise. Never the deployment filesystem on serverless -- it's wiped
// between invocations, so a note would reference a file that no longer exists.

import { config } from './config.js';

export const MAX_BYTES = 20 * 1024 * 1024;

const EXT_FOR_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};

export function blobConfigured() {
  return !!config().storage.blobToken;
}

// Two names are tracked per attachment: the display name the note shows, and
// the storage identifier. The stored name is prefixed with a random id so
// uploads can't collide, and sanitized so a crafted filename can't escape it.
export function storageName(displayName, mimeType) {
  const base = String(displayName || 'file')
    .replace(/\.[^.]*$/, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^[._-]+/, '')
    .slice(0, 70) || 'file';
  const suppliedExt = String(displayName || '').match(/\.([a-zA-Z0-9]{1,12})$/)?.[1]?.toLowerCase();
  const ext = EXT_FOR_MIME[mimeType] || suppliedExt || 'bin';
  return `${crypto.randomUUID()}-${base}.${ext}`;
}

export function displayName(raw) {
  // Strip anything that could break a Content-Disposition header.
  return String(raw || 'file').replace(/[\r\n"\\]/g, '').slice(0, 200) || 'file';
}

// ---- Vercel Blob ----------------------------------------------------------

async function putBlob(name, bytes, mimeType) {
  const { put } = await import('@vercel/blob');
  const result = await put(`apple-queue/${name}`, bytes, {
    access: 'public',
    contentType: mimeType,
    token: config().storage.blobToken,
    // The random prefix is already unguessable; a second one would make the
    // URL we hand the Shortcut differ from the name we stored.
    addRandomSuffix: false,
  });
  return result.url;
}

// ---- filesystem ----------------------------------------------------------

async function uploadDir() {
  const path = await import('node:path');
  return path.join(config().storage.dataDir, 'uploads');
}

async function putFile(name, bytes) {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const dir = await uploadDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), bytes);

  const base = (config().publicBaseUrl || '').replace(/\/+$/, '');
  const rel = `/api/apple-notes/files/${encodeURIComponent(name)}`;
  return base ? base + rel : rel;
}

export async function readFile(name) {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  // Reject traversal outright rather than trying to normalise it away.
  const safe = path.basename(String(name || ''));
  if (!safe || safe !== name) return null;
  try {
    return await fs.readFile(path.join(await uploadDir(), safe));
  } catch {
    return null;
  }
}

export function mimeForName(name) {
  const ext = String(name).split('.').pop().toLowerCase();
  for (const [mime, e] of Object.entries(EXT_FOR_MIME)) if (e === ext) return mime;
  return 'application/octet-stream';
}

// ---- public API ---------------------------------------------------------

export async function store(file) {
  const mimeType = String(file.type || 'application/octet-stream').toLowerCase();
  if (typeof file.size === 'number' && file.size > MAX_BYTES) {
    return { error: `file is larger than ${MAX_BYTES / 1024 / 1024}MB` };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) {
    return { error: `file is larger than ${MAX_BYTES / 1024 / 1024}MB` };
  }

  const name = displayName(file.name);
  const stored = storageName(name, mimeType);
  const usesBlob = blobConfigured();
  let url = usesBlob
    ? await putBlob(stored, bytes, mimeType)
    : await putFile(stored, bytes);

  if (!usesBlob) {
    const separator = url.includes('?') ? '&' : '?';
    url += `${separator}name=${encodeURIComponent(name)}`;
  }

  return { name, storedName: stored, url, mimeType };
}
