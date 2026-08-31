export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { config } from "@/lib/config.js";
import { store } from "@/lib/attachments.js";
import { badRequest, disabled, json, ok, rateLimit, requireAuth, tooMany } from "@/lib/http.js";

export async function POST(request) {
  const auth = requireAuth(request);
  if (auth) return auth;
  if (!config().modules.notes && !config().modules.reminders) return disabled("Attachments");

  // Uploads cost storage, so cap a runaway client.
  if (!rateLimit("upload", 30, 60_000)) return tooMany("too many uploads; try again in a minute");

  let form;
  try {
    form = await request.formData();
  } catch {
    return badRequest("expected a multipart/form-data body");
  }

  const file = form.get("file");
  if (!file || typeof file === "string" || typeof file.arrayBuffer !== "function") {
    return badRequest('expected a file in the "file" field');
  }

  try {
    const result = await store(file);
    if (result.error) return badRequest(result.error);
    return ok(result);
  } catch (err) {
    return json({ ok: false, error: `upload failed: ${err.message}` }, 500);
  }
}
