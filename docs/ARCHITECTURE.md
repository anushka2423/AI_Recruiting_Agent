# Architecture

## Overview

```
Browser (React)
   |  calls /api/*   (no sign-in in Phase 1)
   v
Express API  --- validates input (Zod)
   |            --- applies the rules (state machine, pause switch, audit log)
   v
Supabase (service-role key, server only): Postgres + Storage (private resumes bucket)

Claude API  <--- server/src/lib/claude.js   (configured, no callers yet)
```

Key rules:

- **The browser never touches the database.** All tables have Row Level Security enabled with no policies, so the public anon key can read nothing (and the client does not hold it). Every read and write goes through the API.
- **No authentication yet.** `middleware/actor.js` marks every request as made by "the hiring team". It is the single place to replace when sign-in arrives.
- **The API is the only place business rules live.** The client only decides what to show.
- **Every state change writes an audit event** (who, what, why).

## Repository structure

```
server/src/
  server.js                 starts the HTTP server
  app.js                    builds the Express app and mounts routers under /api
  config/env.js             validated environment (Zod)
  lib/
    supabase.js             service-role client (lazy; 503 if not configured)
    claude.js               Anthropic client (lazy; 503 if not configured)
    errors.js               AppError + unwrap() for Supabase responses
  middleware/
    actor.js                Phase 1 stand-in for sign-in: every request is by "Hiring team"
    validate.js             Zod validation for body/query/params
    errorHandler.js         one JSON error shape for everything
  domain/applicationStates.js   the candidate state machine (pure, unit tested)
  utils/names.js            resume file name -> candidate name, safe file names
  modules/<feature>/        one folder per feature: *.routes.js (HTTP) + *.service.js (logic + data)
    health ai settings audit roles jd applications interviews approvals dashboard
server/tests/               node:test + supertest

client/src/
  main.jsx, App.jsx         providers and routes
  api/                      client.js (fetch), endpoints.js (all calls), hooks.js (TanStack Query)
  components/ui/            Icon, Gate, Modal, Chip, Toast, loading/empty states
  components/layout/        AppShell (header, pause switch, banner), PageHead
  features/<feature>/       home, roles (+jd, wizard), pipeline (board, drawer, modals), approvals,
                            candidates, interviews, history, workflow
  lib/                      constants (state labels, kanban columns), format helpers
  styles/app.css            the prototype's design tokens and styles, unchanged

supabase/migrations/        0001_init.sql, 0002_storage.sql
```

### Why modules with `routes` + `service`

A route file only parses the request and calls a service. A service holds the rules and the Supabase calls. That is enough structure to find things quickly, and when a feature needs more (for example a queue worker), a new module can call the same services. There is deliberately no extra repository layer: Supabase's query builder is already the data-access layer, and wrapping it would add files without adding safety.

## Request flow example: "decline a candidate"

1. Client: `api.applications.decline(id)` -> `POST /api/applications/:id/decline`.
2. `attachActor` marks the request as made by the hiring team.
3. `declineApplication` checks the pause switch, writes a **draft** message, creates a pending `rejection_message` approval, sets the state to `rejected` (remembering the previous state), and logs an audit event.
4. The client refreshes its queries; the card moves to *Closed* and an item appears in **Approvals**.
5. Approving the item marks the draft approved. Nothing is sent: there is no email integration yet.

## Frontend data flow

TanStack Query holds server data. After any successful action `useRun` / `useAction` refreshes every query: the data set is small, and this is simpler and safer than hand-picked cache keys. Routes: `/`, `/roles`, `/roles/:roleId?tab=cands|jd|resumes&c=<applicationId>`, `/new-role/:roleId?step=1..3`, `/approvals`, `/candidates`, `/interviews`, `/history`, `/workflow`.

## Where future phases plug in

| Future capability (PRD) | Seam that already exists |
| --- | --- |
| JD writer agent (Stage 1) | `jd.template.js` produces the draft body today; replace its call in `roles.service.createRole` and `jd.service.revise` with a service that uses `ai.service.complete()`. Approval flow is unchanged |
| Screener (blind scoring, ranking) | `criteria` table (stored with each JD version); add `scores` table keyed by application and criterion; add a `screened_out` transition (state already exists) |
| Scheduler, reminders | `interviews` table and `scheduleInterview` service; swap manual entry for a calendar integration behind the same service |
| Email sending | `messages` table has `status` and `sent_at`; the approval step already gates it. Add a sender that acts on `approved` drafts |
| Publisher, poster | New modules; `roles.status` already separates draft and open |
| Orchestrator / workflow engine | `domain/applicationStates.js` is the single source of legal transitions; `app_settings.paused` and `roles.paused` are the pause switches the PRD requires |
| Trusted mode (relaxed gates) | Gates are explicit in services (`approvals`, `assertNotPaused`); a policy table can replace the hard-coded checks |
