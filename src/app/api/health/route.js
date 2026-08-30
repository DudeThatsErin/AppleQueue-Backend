export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { ok, requireAuth } from "@/lib/http.js";
import { storageMode } from "@/lib/store.js";
import { blobConfigured } from "@/lib/attachments.js";

// What the extension's "Test connection" button calls: proves the backend is
// up, the token is right, and storage is actually wired.
export async function GET(request) {
  const auth = requireAuth(request);
  if (auth) return auth;
  return ok({
    service: "apple-queue",
    time: new Date().toISOString(),
    storage: { queues: storageMode(), attachments: blobConfigured() ? "blob" : "filesystem" },
  });
}
