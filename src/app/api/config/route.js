export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { publicConfig } from "@/lib/config.js";
import { json, requireAuth } from "@/lib/http.js";

// Lets one published extension serve every install: it asks the backend what
// exists instead of shipping per-user builds.
export async function GET(request) {
  const auth = requireAuth(request);
  if (auth) return auth;
  return json(publicConfig());
}
