export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { displayName, mimeForName, readFile } from "@/lib/attachments.js";
import { notFound } from "@/lib/http.js";

// Only used in filesystem (self-hosted) mode -- Blob serves its own URLs.
//
// These are capability URLs: the random prefix in the stored name is the
// secret. That's deliberate, because a Shortcut fetching an attachment mid-run
// can't always attach a header. Anyone holding the URL can read that one file,
// so the name must stay unguessable.
export async function GET(request, { params }) {
  const { name } = await params;
  const bytes = await readFile(name);
  if (!bytes) return notFound("attachment not found");

  const shown = displayName(new URL(request.url).searchParams.get("name") || name);

  return new Response(bytes, {
    headers: {
      "content-type": mimeForName(name),
      "content-disposition": `inline; filename="${shown}"`,
      "content-length": String(bytes.byteLength),
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
