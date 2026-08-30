export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { config } from "@/lib/config.js";
import { badRequest, disabled, ok, rateLimit, readJson, requireAuth, tooMany, upstream } from "@/lib/http.js";

// The extension calls this instead of Google directly, so GOOGLE_PLACES_API_KEY
// never ships inside public extension code.
export async function POST(request) {
  const auth = requireAuth(request);
  if (auth) return auth;

  const { places } = config();
  if (!places.enabled || !places.apiKey) return disabled("Address autocomplete");

  // Places is billed per request. Debounce on the client too.
  if (!rateLimit("places", 60, 60_000)) return tooMany("too many autocomplete requests");

  const body = await readJson(request);
  if (!body) return badRequest("expected a JSON object body");

  const input = typeof body.input === "string" ? body.input.trim().slice(0, 200) : "";
  if (input.length < 3) return ok({ suggestions: [] });

  try {
    const res = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": places.apiKey,
        "X-Goog-FieldMask": "suggestions.placePrediction.text",
      },
      body: JSON.stringify({ input }),
      cache: "no-store",
    });

    if (!res.ok) return upstream(`places api returned ${res.status}`);

    const data = await res.json();
    const suggestions = (data.suggestions || [])
      .map((s) => s?.placePrediction?.text?.text)
      .filter((t) => typeof t === "string" && t)
      .slice(0, 8);

    return ok({ suggestions });
  } catch (err) {
    return upstream(`places lookup failed: ${err.message}`);
  }
}
