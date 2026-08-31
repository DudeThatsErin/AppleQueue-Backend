# Apple Queue backend

Your own backend for [Apple Queue](https://applequeue.erinskidds.com). The
browser extension posts captures here; an iOS Shortcut on your iPhone, iPad, or
Mac polls here and files them into the real Apple Notes, Reminders, and Calendar
apps.

This repository is a **template**. Deploy your own copy: the data, the keys, and
the hosting are yours. Nothing phones home.

The easiest path is the [setup wizard](https://applequeue.erinskidds.com/setup/),
which generates your API key and a paste-ready environment block.

After deployment, open the backend URL and enter that key. The private,
single-page dashboard shows the key and enabled queue tabs, lets you add Notes,
Reminders, and Calendar events without AI, displays everything still pending,
and creates a fresh configured extension ZIP whenever you need one.

## Deploy

1. Use this template (or click Deploy on the wizard's step 4) to create your own
   repository.
2. Import it into Vercel.
3. Set the environment variables from [`.env.example`](.env.example). At minimum
   set `APPLE_QUEUE_API_KEY`. **With no key set, every authenticated route
   returns 401** rather than opening up.
4. Attach a Redis (Upstash) store and a Blob store to the project. Serverless
   filesystems are ephemeral, so on Vercel these are effectively required.

## Run it locally or self-host

```bash
cp .env.example .env
npm install
npm run dev
```

With no `KV_REST_API_*` set, queues are written as JSON under `DATA_DIR`
(`./data`) with an atomic write-then-rename. With no `BLOB_READ_WRITE_TOKEN`,
attachments go there too. That is the intended self-hosted mode; put it behind
your own HTTPS and it behaves the same as the Vercel deployment.

## API

Every route below except `GET /` takes the key as `x-api-key` (or as the `key`
query parameter for Shortcut compatibility).

| Method | Path | What it does |
|---|---|---|
| `GET` | `/api/health` | Liveness plus a token check. This is what the extension's **Test connection** button calls. |
| `GET` | `/api/config` | The secret-free shape the extension reads to learn which modules are on. |
| `GET` | `/api/extension` | Download a private extension ZIP configured with this backend, API key, enabled modules, and setup defaults. |
| `POST` | `/api/apple-notes` | Queue a note. |
| `GET` | `/api/apple-notes/pending` | Everything waiting, as `{ notes: [...] }`. |
| `POST` | `/api/apple-notes/ack` | `{ "ids": [...] }`, meaning created, so remove them. |
| `DELETE` | `/api/apple-notes` | Drop a queued item without creating it. |
| `POST` | `/api/apple-notes/upload` | Store an attachment; returns a fetchable URL. |
| `GET` | `/api/apple-notes/files/[name]` | Fetch a stored attachment. |
| `POST` `GET` `DELETE` | `/api/reminders`, `/pending`, `/ack` | Same shape, `{ reminders: [...] }`. |
| `POST` `GET` `DELETE` | `/api/calendar`, `/pending`, `/ack` | Same shape, `{ events: [...] }`. |
| `POST` | `/api/ai/test` | Test the browser-selected OpenAI, Anthropic, Gemini, or Ollama configuration. |
| `POST` | `/api/ai/parse` | Natural language to a filled Note, Reminder, or Event draft. Requires `AI_ENABLED`. |
| `POST` | `/api/places/autocomplete` | `{ "input": "..." }` to address suggestions. Requires `PLACES_ENABLED`. |

`/pending` is **not destructive**. Items come back on every poll until you
acknowledge them, which is what protects a Shortcut that dies halfway through.
The flip side: a Shortcut missing its `/ack` step will create the same item
forever.

## Security

Attachment URLs are capability URLs. They are unguessable and
**unauthenticated**, because a Shortcut fetching one mid-run cannot reliably
attach a header. Treat the URL itself as the secret.

If your key leaks, change `APPLE_QUEUE_API_KEY`, redeploy, and update the
extension and your Shortcuts.

AI provider keys are entered in the extension and stored in the browser's local
extension storage rather than Sync. The authenticated backend receives a key
only for the provider request it is proxying; it does not persist that key.

Full reference: <https://applequeue.erinskidds.com/docs/>

## License

MIT. See [LICENSE](LICENSE).
