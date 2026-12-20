# Hiring Assistant

A hiring workspace where people run the hiring loop (role brief, job description, resumes, interviews, decisions) with every irreversible step behind an approval. **This repository is Phase 1: the foundation.** It now has sign-in (admins and employees, see below), one AI agent (the JD Writer), no resume parsing or scoring, no email, calendar or job-portal integrations. See [docs/DECISIONS.md](docs/DECISIONS.md) for what is deliberately left out and why.

| Layer | Choice |
| --- | --- |
| Frontend | React 18 + Vite, React Router, TanStack Query |
| Backend | Node.js 20+, Express 5, Zod validation |
| Database and file storage | Supabase (Postgres, Storage) |
| AI | Claude (Sonnet 5.5) on Microsoft Foundry via the Anthropic SDK (job descriptions, must-have and question suggestions). Optional: without a key the app uses plain templates |

> **Sign-in and roles.** Every page and API route needs a signed-in person, except the public job page (`/jobs/<role id>`) and its apply form. **Admins** can do everything, including adding employees, designations and interview levels (the Team page). **Employees** can do all the hiring work (roles, approvals, interviews, feedback) but cannot see or use the Team page. Create the first admin with `npm run create-admin -w server -- you@company.com "Your Name" "a-long-password"` after running migrations `0004` and `0005`.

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
