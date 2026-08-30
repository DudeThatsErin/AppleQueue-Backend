export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { config } from "@/lib/config.js";
import { badRequest, disabled, ok, rateLimit, readJson, requireAuth, tooMany, upstream } from "@/lib/http.js";

// Free text -> a typed, titled capture. The model decides type and title only;
// it is never asked to invent an ISO timestamp, because small models are bad at
// date arithmetic and the client already knows "now".
const SYSTEM = `You turn a short piece of text into a structured capture.
Reply with JSON only, no prose, no code fences:
{"type":"note"|"reminder"|"event","title":"short title","body":"remaining detail","when":"the date/time phrase found in the text, or empty"}
Rules:
- "event" only if the text implies a specific time or meeting.
- "reminder" if it is a task or something to do.
- "note" otherwise.
- Keep the title under 80 characters and do not invent facts.
- Put the date phrase verbatim in "when". Never compute a date yourself.`;

function extractJson(raw) {
  // Models wrap JSON in fences or commentary; scan for the first balanced object.
  const start = raw.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  for (let i = start; i < raw.length; i++) {
    if (raw[i] === "{") depth++;
    else if (raw[i] === "}" && --depth === 0) {
      try {
        return JSON.parse(raw.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export async function GET(request) {
  const auth = requireAuth(request);
  if (auth) return auth;
  const { ai } = config();
  const enabled = ai.enabled && !!ai.baseUrl && !!ai.model;
  return ok({ enabled, model: enabled ? ai.model : null });
}

export async function POST(request) {
  const auth = requireAuth(request);
  if (auth) return auth;

  const { ai } = config();
  if (!ai.enabled || !ai.baseUrl || !ai.model) return disabled("AI parsing");

  // Model calls cost money and are slow; one at a time per instance.
  if (!rateLimit("ai", 20, 60_000)) return tooMany("too many parse requests");

  const body = await readJson(request);
  if (!body) return badRequest("expected a JSON object body");

  const text = typeof body.text === "string" ? body.text.trim().slice(0, 4000) : "";
  if (!text) return badRequest("text is required");

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ai.timeoutMs);

  try {
    const res = await fetch(`${ai.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(ai.apiKey ? { authorization: `Bearer ${ai.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: ai.model,
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: text },
        ],
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) return upstream(`ai provider returned ${res.status}`);

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content || "";
    const parsed = extractJson(content);
    if (!parsed) return upstream("ai provider did not return usable JSON");

    const type = ["note", "reminder", "event"].includes(parsed.type) ? parsed.type : "note";

    return ok({
      capture: {
        type,
        title: String(parsed.title || text).trim().slice(0, 200),
        body: String(parsed.body || "").trim().slice(0, 4000),
        when: String(parsed.when || "").trim().slice(0, 200),
      },
      model: ai.model,
      ms: Date.now() - started,
    });
  } catch (err) {
    if (err.name === "AbortError") return upstream(`ai provider timed out after ${ai.timeoutMs}ms`);
    return upstream(`ai request failed: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}
