# Subify API Server

Express backend for Subify: it proxies everything that needs a secret (exchange
rates, logos, the Z.AI model), stores short links, collects anonymous usage
statistics and serves the admin dashboard. It also serves the static frontend,
so the whole app can run on a single origin.

## Setup

```bash
cd api
npm install
cp .env.example .env   # then fill in the keys you need
npm start              # → http://localhost:3002
```

`npm run dev` is the same command; there is no build step.

## Endpoints

### Public

| Method | Path | Purpose |
| --- | --- | --- |
| `GET`  | `/health` | Health check |
| `GET`  | `/api/rates` | Exchange rates (cached 6 h, two upstream providers) |
| `GET`  | `/api/logo/:domain` | Logo proxy + on-disk cache, letter avatar fallback |
| `GET`  | `/api/check-limit` | Remaining AI quota for the caller |
| `POST` | `/api/transcribe` | Voice → text (16 kHz WAV, split into clips under 30 s) |
| `POST` | `/api/analyze-text` | Text → subscriptions |
| `POST` | `/api/analyze-photo` | Screenshot / photo → subscriptions (jpg/png) |
| `POST` | `/api/categorize` | Auto-categorize a service |
| `POST` | `/api/tips` | AI spending tips |
| `POST` | `/api/shorten` · `GET /api/resolve/:id` | Short links |

### Analytics intake

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/track` | Visit / session / feature / view / error events |
| `POST` | `/api/track/subs` | Subscription snapshot (max 1 per hour per id) |
| `POST` | `/api/track/forget` | Erase everything stored for an anonymous id |

All three are fire-and-forget and only receive data while the user keeps
**Settings → Privacy → Share statistics** enabled (default on).

### Admin (Bearer token from `/api/admin/login`)

`/api/admin/analytics?source=frontend|server&period=…`, `/api/admin/subs`,
`/api/admin/visitors[/:anonId]`, `/api/admin/ai-logs`, `/api/admin/hits`,
`/api/admin/errors`, `/api/admin/links`, `/api/admin/settings`,
`/api/admin/db-info`, `/api/admin/clear-logs`, `/api/admin/stats` (legacy),
`/api/admin/ai` (GET status / POST `{ apiKey }`, empty removes it),
`/api/admin/ai/test` (one tiny live request).

`period` accepts `today`, `1d`, `7d`, `30d`, `90d`, `180d`, `365d`, `all`, or an
explicit `from`/`to` pair in epoch milliseconds.

## Dashboard

Open `/dashboard` and sign in with the password behind
`DASHBOARD_PASSWORD_HASH`. Generate the value with:

```bash
node -e "const c=require('crypto');const s=c.randomBytes(16);const k=c.scryptSync(process.argv[1],s,64);console.log('scrypt\$'+s.toString('hex')+'\$'+k.toString('hex'))" 'your-password'
```

Docker Compose interpolates `$` in an `env_file`, so write each `$` of the value
as `$$` there; a plain `node --env-file` or shell export takes it as is.

Sections: Overview, Users, Geography, Features, AI models, Subscriptions, Logs,
Settings. The header switch chooses the data source — **Frontend** (what browsers
report) or **Server** (what the backend observed on its own). Subscriptions are
frontend-only; AI models are server-only.

## AI (Z.AI)

`zai.js` is the only AI client. Every AI endpoint uses one chat model
(`ZAI_MODEL`, default `glm-5.3-flash`, text + image input) and voice uses
`ZAI_ASR_MODEL` (`glm-asr-2512`, wav/mp3 only, ≤ 30 s per clip).

| Variable | Effect |
| --- | --- |
| `ZAI_API_KEY` | API key. A key saved in the dashboard (Settings → AI · Z.AI, stored in `analytics.db`) overrides it |
| `ZAI_MODEL` | Chat model for text and images (default `glm-5.3-flash`) |
| `ZAI_ASR_MODEL` | Speech-to-text model (default `glm-asr-2512`) |
| `ZAI_BASE_URL` | Default `https://api.z.ai/api/paas/v4`; `https://open.bigmodel.cn/api/paas/v4` for mainland accounts |
| `ZAI_REASONING_EFFORT` | `low` (default), `high` or `max`; empty omits it. `glm-5.3-flash` cannot switch thinking off |

With no key, `/api/analyze-text`, `/api/analyze-photo`, `/api/transcribe` and
`/api/tips` answer `503 { "error": "ai_not_configured" }`, which the app turns
into a translated "AI import isn't set up" message; `/api/categorize` quietly
returns `Other`. Rate limits (`TEXT_LIMIT`, `PHOTO_LIMIT`, …) are in
`.env.example`.

## Storage

SQLite (`better-sqlite3`, WAL) in `db/`:

- `links.db` — short links
- `analytics.db` — `events`, `visitors`, `sub_snapshots`, `sub_items`,
  `server_hits`, `ai_requests`, `settings`

Schema migrations run at startup (`CREATE TABLE IF NOT EXISTS` + `ensureColumn`),
so an existing database is upgraded in place. Retention defaults to 30 days and
is configurable from the dashboard; the newest snapshot per visitor is never
pruned.

Client IP addresses are never written to disk — they are used for the country
lookup (`fast-geoip`, offline MaxMind data) and for a daily visitor hash, then discarded.

### Environment variables used by analytics

| Variable | Effect |
| --- | --- |
| `DASHBOARD_PASSWORD_HASH` | `scrypt$<salt>$<key>` for the dashboard password (anything else rejects every login). Without it `/api/admin/*` returns 503 |
| `ANALYTICS_SALT` | Salt for the daily visitor hash. Optional — a random one is generated per restart, which only makes returning visitors look new across restarts |
| `TELEGRAM_REPORTS_BOT_TOKEN` / `TELEGRAM_REPORTS_CHAT_ID` | Daily/weekly/monthly report delivery (falls back to `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID`) |

Retention (set in the dashboard, 30 days by default) prunes events, AI logs and
server hits. Visitors not seen inside that window are dropped entirely, together
with their snapshots — so the profile table stays bounded and "current spend"
only counts people who still use the app.

### Storage and limits

| Variable | Effect |
| --- | --- |
| `SUBIFY_DB_DIR` | Where `links.db` and `analytics.db` live (default `api/db`) |
| `LOGO_DIR` | Logo cache directory (default `api/logo`) |
| `LOGO_CACHE_MAX_MB` | Cache ceiling, default 512. A sweep every 6 h evicts least-recently-served files down to 80% of it |
| `LOGO_MISS_LIMIT` / `LOGO_MISS_RESET_HOURS` | Per-IP budget for cache misses (default 60/hour). Hits are free; over budget returns a letter avatar with 429 |
| `INGEST_LIMIT` / `INGEST_RESET_HOURS` | Per-IP ceiling on `/api/track*` (default 240/hour) |
| `FRONTEND_URL` | Allowed CORS origin. `*` allows any origin and drops credentials |

## Tests

```bash
npm test
```

Boots the real server against a throwaway database and logo cache, then checks
the static guard, CORS, share-link normalization, rate limits, dashboard auth and
the Z.AI flow against a local mock of its API (no key, key set from the
dashboard, text/photo/voice payloads). No network access and no effect on the
working data.

## Deployment

Runs as the `subify-api` container in the central `_infra` stack (see
`compose.stack.yaml`). It needs a persistent volume for `db/` — that is where
every short link and all analytics live — and one for `logo/` to avoid
re-fetching logos.
