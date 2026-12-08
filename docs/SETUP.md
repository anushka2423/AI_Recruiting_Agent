# Setup

## Prerequisites

- Node.js 20 or newer (developed on 24) and npm 10+
- A Supabase project (free tier is fine)
- Optional in Phase 1: an Anthropic API key

## 1. Install

```bash
npm install        # installs both workspaces (client and server)
```

## 2. Create the database

In the Supabase dashboard, open **SQL Editor** and run, in order:

1. `supabase/migrations/0001_init.sql` creates the tables, enums, triggers and locks every table down with Row Level Security.
2. `supabase/migrations/0002_storage.sql` creates the private `resumes` bucket.
3. `supabase/migrations/0003_discovery.sql` adds the two tables for profile suggestions (only needed if you will use them).

(With the Supabase CLI: `supabase link` then `supabase db push`. On plain Postgres, run only `0001`.)

## 3. About sign-in

Phase 1 has **no sign-in**. Every action is recorded as "Hiring team". Because the API holds the database key, **do not expose it to the public internet**: run it locally or on a private network. Authentication is the next thing to add (see `docs/DECISIONS.md`). Supabase Auth is not used, so there is nothing to configure here.

## 4. Environment variables

### `server/.env`

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `PORT` | no | `4000` | API port |
| `NODE_ENV` | no | `development` | `development`, `test` or `production` |
| `CLIENT_ORIGIN` | no | `http://localhost:5173` | Allowed browser origin(s) for CORS. Comma-separate several |
| `SUPABASE_URL` | yes | | Project URL (Project settings > API) |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | | **Secret.** Server only. Bypasses Row Level Security |
| `RESUME_BUCKET` | no | `resumes` | Storage bucket for resumes |
| `ANTHROPIC_API_KEY` | no | | Enables the Claude client. Only the status endpoint uses it in Phase 1 |
| `CLAUDE_MODEL` | no | `claude-sonnet-5-5` | Model ID used by the Claude service |
| `COMPANY_NAME` | no | | Shown in job descriptions. Empty: the writer says "we" and names no company |
| `APIFY_TOKEN` | no | | **Secret.** Apify API token for profile suggestions. Server only |
| `APIFY_ACTOR_ID` | no | `data-slayer/linkedin-people-search` | The Apify actor that searches people. Another actor needs a change in `agents/profileSuggester/adapter.js` |
| `DISCOVERY_MAX_RESULTS` | no | `25` | Most people one search may return (hard limit 50). Controls cost |
| `DISCOVERY_MAX_RUNS_PER_DAY` | no | `10` | Searches allowed per day across all roles |

The server starts without Supabase configured so you can see what is missing: `GET /api/health` reports `not_configured`, and data routes return `503 supabase_not_configured`.

### `client/.env` (both optional)

| Variable | Purpose |
| --- | --- |
| `VITE_API_PROXY` | Where Vite forwards `/api` in development. Default `http://127.0.0.1:4000`. **Set it if you change `PORT` in `server/.env`**, then restart |
| `VITE_API_URL` | Production only: the full API origin, e.g. `https://api.example.com` |

The client needs no keys. Never put the service-role key or the Anthropic key in a `VITE_` variable: those are bundled into the browser.

## 5. Run

```bash
npm run dev            # both, with logs side by side (stops both if one fails)
npm run dev:server     # API only  -> http://localhost:4000/api/health
npm run dev:client     # app only  -> http://localhost:5173
```

## 6. Test and build

```bash
npm test               # server: state machine, helpers, HTTP smoke tests (no database needed)
npm run lint           # client
npm run build          # production bundle in client/dist
```

## Troubleshooting

- **"Cannot reach the API" in the app**: the API is not running, or is on a different port from the one the client expects. Run `npm run dev` (not only `dev:client`), then open `http://localhost:4000/api/health`. If you changed `PORT`, set `VITE_API_PROXY` to match and restart.
- **"The database is not configured"**: fill `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `server/.env`, then restart the server.
- **"Port 4000 is already in use"**: stop the other process, or change `PORT` and `VITE_API_PROXY`.

## First-run checklist (needs your Supabase project)

1. `curl localhost:4000/api/health` shows `"database":"ok"`.
2. Open `http://localhost:5173`.
3. **+ New role** > fill the form > a job description draft appears. Approve it. The role shows under **Roles**.
4. **Add resumes** with a PDF. The candidate appears under *Applied*, and **View resume** opens it.
5. Drag the card to *Shortlisted*, record a first interview, add feedback, then approve *Move ahead*.
6. Decline a candidate. A *Decline email* item appears under **Approvals** (nothing is emailed).
7. **History** shows every step above with who did it.

## Deploying (outline)

Add authentication first (Phase 1 has none). Then build the client (`npm run build`) and serve `client/dist` from any static host with an SPA fallback to `index.html`. Run the server with `npm start -w server` behind HTTPS, with `CLIENT_ORIGIN` set to the client's origin and `VITE_API_URL` set at build time to the API's origin.

## Deploying on Vercel (services)

`vercel.json` at the repo root defines two services in one Vercel project: `client` (the Vite app, served at `/`) and `server` (the Express API, served at `/api/*`; entry file `server/src/index.js`, which exports the app without listening). The two share one domain, so the browser calls `/api/...` on the same origin and `VITE_API_URL` stays empty. The services do not call each other, so there are no bindings.

1. Import the GitHub repo in Vercel and leave the root directory as the repo root.
2. Add the server's environment variables in the project settings (never in git): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESUME_BUCKET`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `APIFY_TOKEN`, `COMPANY_NAME` and the optional discovery settings from `server/.env.example`.
3. Run any new `supabase/migrations/*.sql` file in the Supabase SQL Editor before deploying code that needs it.
4. There is no sign-in yet: turn on Deployment Protection (or another access control) so the deployed API is not open to the internet.

Known limits on serverless: request bodies are capped at about 4.5 MB (resume uploads allow 10 MB), long requests (the job description stream, Apify searches of one to two minutes) are bound by the function's maximum duration, and the "search already running" lock is in server memory, so it only holds within one instance.
