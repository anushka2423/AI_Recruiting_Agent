# API

Base path `/api`. JSON in and out, except resume upload (multipart). **There is no authentication in Phase 1:** every route is open to whoever can reach the server, and changes are recorded as "Hiring team".

## Errors

Every error has the same shape:

```json
{ "error": { "code": "invalid_transition", "message": "Plain-language message", "details": {} } }
```

| Status | Codes |
| --- | --- |
| 400 | `validation_error` (with `details` per field), `bad_request`, `upload_error`, `bad_file_type`, `no_files`, `use_specific_action` |
| 404 | `not_found` |
| 409 | `conflict`, `invalid_transition`, `paused`, `already_decided`, `jd_not_approved`, `not_editable`, `no_live_version` |
| 503 | `supabase_not_configured`, `claude_not_configured` |
| 500 | `database_error`, `storage_error`, `internal_error` |

## System

| Method and path | Description |
| --- | --- |
| `GET /health` | `{ status, supabase, claude, database? }`: whether each dependency is configured and the database reachable |
| `POST /ai/jd-writer/preview` | Body: same fields as `POST /roles`. Runs the JD Writer without saving anything. Returns `{ body, criteria, meta }` (`meta`: writer, model, sources, questions, issues, attempts). Needs `ANTHROPIC_API_KEY`; falls back to the standard template otherwise |
| `GET /ai/status` | `{ configured, model }`. The only Claude-related endpoint in Phase 1 |
| `GET /settings` | `{ paused }` |
| `PUT /settings/pause` | Body `{ paused: boolean }`. Blocks approvals and interview bookings while on |
| `GET /dashboard` | `{ funnel: {state: n}, totalApplicants, openRoles, rolesTotal, pendingApprovals }` |
| `GET /audit?limit&roleId&entityId` | `{ events: [...] }`, newest first |

## Roles and job descriptions

| Method and path | Description |
| --- | --- |
| `GET /roles` | Roles with `applicationCounts`, `applicationTotal`, `pendingApprovals`, `jdApproved`, `jdVersion`, `ownerName` |
| `POST /roles` | Body `{ title, team (one of Consulting, LegalGraph AI, allNeurons AI, AI Education, AI Community, AI Evaluation), level: Junior\|Mid\|Senior\|Lead, location, mustHaves }`. Saves the brief and returns `{ role }` straight away. The job description is written next by `/roles/:id/jd/generate` |
| `POST /roles/:id/jd/generate` | Writes the first job description draft with the JD Writer and streams it as server-sent events (`text/event-stream`): `{type:"partial", attempt, partial}` as it is written, `{type:"status", message}`, then `{type:"done", questions}`; or `{type:"busy"}` if it is already being written, or `{type:"error", message}`. The draft is saved even if the client disconnects. Does nothing if the role already has a draft |
| `GET /roles/:id` | Role plus `versions[]` (each with `criteria[]`), `applicationCounts`, `pendingApprovals[]` |
| `PUT /jd-versions/:id` | Edit the wording of a **pending** version. Body `{ headline, tagline, introTitle, intro[], responsibilities[], mustHaves[], goodToHave[], mindset{intro,points[],closing[]} }` |
| `POST /roles/:id/jd/revise` | Body `{ note }`. Opens the next version (a copy) for editing and approval. A pending version is superseded; an approved one stays live until the new one is approved |

## Profile suggestions (Profile Finder agent)

Searches need `APIFY_TOKEN` and an approved job description.

| Method and path | Description |
| --- | --- |
| `GET /roles/:id/discovery` | `{ enabled, ready, maxResults, runsToday, runsPerDay, costPerProfileUsd, suggestions[], searches[] }` |
| `POST /roles/:id/discovery/plan` | Shows the search the agent would run. Nothing is sent to Apify. Not used by the app any more |
| `POST /roles/:id/discovery/run` | No body needed: plans a search from the approved JD, runs it (looser fallbacks if Apify rejects a title), rates and saves people (weak matches are dropped; people outside the level's experience band are dropped: Junior 1-3, Mid 3-6, Senior 4-8, Lead 7-15 years), returns the same shape as `GET`. `searchedForCurrentJd` is true once a search exists for the current approved JD, and the app only searches automatically when it is false. Blocked while paused; limited per day |
| `POST /roles/:id/discovery/suggestions/:sid/dismiss` | Hides a suggestion ("Not for this role") |

Extra error codes: `jd_not_approved`, `apify_not_configured`, `apify_auth`, `apify_credit`, `apify_actor`, `apify_input`, `apify_unreachable`, `apify_error` (all 4xx or 5xx), `daily_limit` (429).

## Applications (candidates in a role)

| Method and path | Description |
| --- | --- |
| `GET /roles/:id/applications` | All applications for a role with candidate, role and interviews |
| `POST /roles/:id/applications` | Multipart, field `resumes` (up to 20 files, PDF/DOC/DOCX, 10 MB each). Role's JD must be approved. Returns `{ added[], duplicates[], failed[] }`. Allowed at any time, whatever stage others are in |
| `GET /applications?state&roleId&q` | Cross-role list (Candidates page) |
| `GET /applications/:id` | One application |
| `GET /applications/:id/resume-url` | `{ url, filename, expiresInSeconds }` (signed, 5 minutes) |
| `POST /applications/:id/fill-contact` | Reads the stored resume (PDF or DOCX) and fills email and phone **only where they are empty**; returns `{ application, filled[] }`. Resumes are also read when uploaded |
| `POST /applications/:id/move` | Body `{ to, reason? }`. `to` must be one of `applied`, `shortlisted`, `advanced`, `handed_to_humans` and a legal transition. `advanced` and `handed_to_humans` are blocked while paused |
| `POST /applications/:id/decline` | Closes the candidate, creates a draft decline message and a pending approval. Blocked while paused |
| `POST /applications/:id/reopen` | Restores a declined candidate to their previous state; removes the pending draft and approval |
| `POST /applications/:id/hold` | Toggles `on_hold` |
| `PATCH /applications/:id/candidate` | Body: any of `full_name, email, phone, source_channel, referred_by` |
| `POST /applications/:id/interviews` | Body `{ round: 1\|2, interviewer, scheduledAt (ISO with offset), videoLink? }`. Round 1 needs `shortlisted`; round 2 needs `advanced`. Blocked while paused |

## Interviews

| Method and path | Description |
| --- | --- |
| `GET /interviews?from&to` | Interviews in a time range (ISO), with candidate and role |
| `POST /interviews/:id/scorecard` | Multipart: `transcript` (the call write-up, **required**, TXT/PDF/DOC/DOCX, 10 MB), `ratings` (JSON `{criterion: 1-5}`), `notes`, `recommendation` (`advance`\|`reject`). A round 1 scorecard moves the candidate to `round1_done` |
| `GET /interviews/:id/transcript-url` | `{ url, filename, expiresInSeconds }`: a 5-minute link to read the call write-up |

## Approvals

| Method and path | Description |
| --- | --- |
| `GET /approvals` | Pending approvals with role, candidate and draft message |
| `POST /approvals/:id/approve` | `jd`: approves the version (older approved version becomes superseded; role becomes `open`). `rejection_message`: marks the draft approved (not sent). Blocked while paused |
| `POST /approvals/:id/reject` | `rejection_message`: reopens the candidate. `jd`: discards the pending version, only if another version is live |
| `POST /approvals/approve-all` | Approves every pending item |
