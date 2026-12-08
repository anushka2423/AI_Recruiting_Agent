# Database

Postgres on Supabase. Source of truth: `supabase/migrations/0001_init.sql` (and `0002_storage.sql` for the bucket).

## Access model

- Row Level Security is **enabled on every table with no policies**. The anon key cannot read or write data directly.
- The Express API connects with the **service-role key** and there are no user accounts in Phase 1: any request to the API is allowed and recorded as "Hiring team".
- Resumes live in the private `resumes` bucket at `<roleId>/<applicationId>/<filename>`. The API hands out 5-minute signed URLs.

## Entity relationships

```
roles ──< jd_versions ──< criteria
  │
  └──< applications >── candidates
         │
         ├──< interviews
         ├──< messages
         └──< approvals  (also links to roles, jd_versions, messages)
audit_events (references roles loosely)     app_settings (key/value)
```

## Tables

| Table | Purpose | Key columns |
| --- | --- | --- |
| `roles` | A job opening | `title, team, level, location, must_haves`, `status` (`jd_pending`, `open`, `closed`), `paused`, `owner_name` (text, default "Hiring team") |
| `jd_versions` | Every job description version; approved ones are kept | `role_id, version`, `status` (`pending`, `approved`, `superseded`), `body` (jsonb), `change_note`, `approved_at`. Unique `(role_id, version)` |
| `criteria` | Written screening criteria agreed with a JD version (PRD "Criteria"). Stored now; used for feedback labels and for screening in a later phase | `jd_version_id, name, weight, evidence_signals, is_knockout, position` |
| `candidates` | A person | `full_name, email, phone, source_channel, referred_by`, `consent_at` (null = not recorded) |
| `applications` | A candidate applying to one role; holds the state | `role_id, candidate_id`, `state`, `previous_state` (for reopen), `on_hold`, resume path/filename/size. Unique `(role_id, candidate_id)` |
| `interviews` | An interview a person arranged and recorded | `application_id, round (1|2), interviewer, scheduled_at, video_link`, `status`, `scorecard` (jsonb) |
| `messages` | Drafts of messages to candidates | `application_id, kind, subject, body`, `status` (`draft`, `approved`, `sent`), `sent_at` (stays null in Phase 1) |
| `approvals` | The approvals inbox | `type` (`jd`, `rejection_message`), `status`, links to role / application / jd version / message, `decided_at`, `note` |
| `audit_events` | Append-only history of every change | `actor_type` (`human`, `agent`, `system`), `actor_label` ("Hiring team" in Phase 1), `action`, `reason`, `entity_type/id`, `role_id`, `details` |
| `app_settings` | Global switches | `paused` (the pause switch; the app no longer shows a button for it, so it stays off unless set here or through `PUT /api/settings/pause`) |

### JSON shapes

`jd_versions.body`:

```json
{ "headline": "...", "tagline": "...", "introTitle": "...", "intro": ["..."], "responsibilities": ["..."],
  "mustHaves": ["..."], "goodToHave": ["..."], "mindset": { "intro": "...", "points": ["..."], "closing": ["..."] },
  "meta": { "writer": "jd-writer", "model": "...", "sources": [], "questions": [], "issues": [] } }
```

`interviews.scorecard`:

```json
{ "ratings": { "<criterion name>": 1-5 }, "notes": "...", "recommendation": "advance" | "reject", "transcript": { "filename": "...", "path": "<roleId>/<applicationId>/writeup-<interviewId>-<file>" }, "transcriptFilename": "..." }
```

## Candidate state machine

Enum `application_state` uses the PRD's states. The UI shows plain-language labels (see `client/src/lib/constants.js`).

| Database state | Shown as |
| --- | --- |
| `applied` | Applied |
| `screened_out` | Set aside (reserved: nothing sets it in Phase 1) |
| `shortlisted` | Shortlisted |
| `round1_scheduled` | First interview booked |
| `round1_done` | First interview done |
| `advanced` | Moved ahead |
| `round2_scheduled` | Second interview booked |
| `handed_to_humans` | Ready for offer |
| `rejected` | Not selected |

Legal transitions (`server/src/domain/applicationStates.js`, unit tested):

```
applied ─> shortlisted ─> round1_scheduled ─> round1_done ─> advanced ─> round2_scheduled ─> handed_to_humans
   ^            |               |                  |             |               |                 |
   └────────────┘               └──────────────────┴─────────────┴───────────────┴─────────────────┴─> rejected
                                                                                                       │ (reopen: back to previous_state)
```

Some steps are only reachable through their own action, so the data stays consistent: booking an interview creates the `interviews` row and moves the state; saving a scorecard moves `round1_scheduled` to `round1_done`; declining writes a draft message and an approval.

## Migrations

Plain SQL files, applied in filename order. To change the schema add `0003_*.sql`; do not edit applied files.
