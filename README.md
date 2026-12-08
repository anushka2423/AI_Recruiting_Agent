# Hiring Assistant

A hiring workspace where people run the hiring loop (role brief, job description, resumes, interviews, decisions) with every irreversible step behind an approval. **This repository is Phase 1: the foundation.** It has no sign-in (everyone acts as "the hiring team"), one AI agent (the JD Writer), no resume parsing or scoring, no email, calendar or job-portal integrations, and a Profile Finder that suggests public LinkedIn profiles through Apify. See [docs/DECISIONS.md](docs/DECISIONS.md) for what is deliberately left out and why.

| Layer | Choice |
| --- | --- |
| Frontend | React 18 + Vite, React Router, TanStack Query |
| Backend | Node.js 20+, Express 5, Zod validation |
| Database and file storage | Supabase (Postgres, Storage) |
| AI | Claude via `@anthropic-ai/sdk`: configuration and a thin service only |

> **There is no authentication in Phase 1.** Anyone who can reach the API can use it. Run it locally or on a private network only.

## Quick start

```bash
npm install
cp server/.env.example server/.env     # fill in Supabase URL + service-role key
# apply supabase/migrations/*.sql to your project (see docs/SETUP.md)
npm run dev                            # API on :4000, app on :5173
```

Full instructions, including creating the first user: [docs/SETUP.md](docs/SETUP.md).

## Documentation

| Doc | What is in it |
| --- | --- |
| [docs/SETUP.md](docs/SETUP.md) | Prerequisites, environment variables, database setup, running, testing |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System overview, project structure, request flow, how to add a feature |
| [docs/DATABASE.md](docs/DATABASE.md) | Tables, enums, relationships, state machine, access model |
| [docs/API.md](docs/API.md) | Every endpoint, request and response shape, errors |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisions, conflicts found between the PRD / workflow / prototype, scope boundaries, open questions |

## Repository layout

```
client/      React app (Vite)
server/      Express API
supabase/    SQL migrations (run in order)
docs/        Documentation
legacy/      The original single-file HTML prototype, kept for reference only
```

## Status

Verified: migrations apply on a clean Postgres; server unit and HTTP tests pass; the client builds and lints; the app renders against fixture data. **Not yet verified:** the API against a live Supabase project (it needs your credentials). Follow the checklist at the end of [docs/SETUP.md](docs/SETUP.md) on first run.
