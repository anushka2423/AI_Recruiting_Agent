-- Hiring Assistant: Phase 1 schema.
-- Plain Postgres (works on Supabase). Safe to run on an empty database only.
-- Phase 1 has no sign-in, so there are no user tables; see docs/DECISIONS.md.
-- Access model: the Express API uses the service-role key. Row Level Security is
-- enabled on every table with NO policies, so the anon/authenticated keys cannot
-- read or write anything directly. All access goes through the API.

create extension if not exists pgcrypto;

-- ---------- enums ----------
create type role_status as enum ('jd_pending', 'open', 'closed');
create type jd_status as enum ('pending', 'approved', 'superseded');
-- Candidate states follow the PRD ("every candidate sits in exactly one state").
create type application_state as enum (
  'applied', 'screened_out', 'shortlisted',
  'round1_scheduled', 'round1_done', 'advanced',
  'rejected', 'round2_scheduled', 'handed_to_humans'
);
create type approval_type as enum ('jd', 'rejection_message');
create type approval_status as enum ('pending', 'approved', 'rejected');
create type message_status as enum ('draft', 'approved', 'sent');
create type interview_status as enum ('scheduled', 'completed', 'cancelled');
create type actor_type as enum ('human', 'agent', 'system');

-- ---------- helpers ----------
create or replace function set_updated_at() returns trigger as $$
begin new.updated_at = now(); return new; end;
$$ language plpgsql;

-- ---------- roles (job openings) ----------
create table roles (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  team        text not null,
  level       text not null,
  location    text not null,
  must_haves  text not null default '',
  owner_name  text not null default 'Hiring team',
  status      role_status not null default 'jd_pending',
  paused      boolean not null default false,          -- per-role pause switch (PRD guardrails)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger roles_updated before update on roles for each row execute function set_updated_at();

-- ---------- job description versions (approved versions are kept forever) ----------
create table jd_versions (
  id           uuid primary key default gen_random_uuid(),
  role_id      uuid not null references roles (id) on delete cascade,
  version      int not null,
  status       jd_status not null default 'pending',
  body         jsonb not null,        -- { about, responsibilities[], mustHaves[], idealCandidate{...} }
  change_note  text not null default '',
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (role_id, version)
);
create index jd_versions_role_idx on jd_versions (role_id);

-- ---------- written criteria agreed with the JD (stored now, used for scoring in a later phase) ----------
create table criteria (
  id               uuid primary key default gen_random_uuid(),
  jd_version_id    uuid not null references jd_versions (id) on delete cascade,
  name             text not null,
  weight           int not null check (weight between 0 and 100),
  evidence_signals text not null default '',
  is_knockout      boolean not null default false,
  position         int not null default 0
);
create index criteria_jd_idx on criteria (jd_version_id);

-- ---------- candidates and their applications ----------
create table candidates (
  id              uuid primary key default gen_random_uuid(),
  full_name       text not null,
  email           text,
  phone           text,
  source_channel  text not null default 'Resume upload',
  referred_by     text,
  consent_at      timestamptz,                  -- when the candidate agreed (PRD privacy). Null = not recorded yet.,
  created_at      timestamptz not null default now()
);

create table applications (
  id               uuid primary key default gen_random_uuid(),
  role_id          uuid not null references roles (id) on delete cascade,
  candidate_id     uuid not null references candidates (id) on delete cascade,
  state            application_state not null default 'applied',
  previous_state   application_state,           -- used by "reopen"
  on_hold          boolean not null default false,
  resume_path      text,                        -- object path in the private `resumes` bucket
  resume_filename  text,
  resume_size_kb   int,
  applied_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (role_id, candidate_id)
);
create index applications_role_idx on applications (role_id);
create index applications_state_idx on applications (state);
create trigger applications_updated before update on applications for each row execute function set_updated_at();

-- ---------- interviews (booked and recorded by people in Phase 1) ----------
create table interviews (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references applications (id) on delete cascade,
  round           int not null check (round in (1, 2)),
  interviewer     text not null,
  scheduled_at    timestamptz not null,
  video_link      text,
  status          interview_status not null default 'scheduled',
  scorecard       jsonb,      -- { ratings: {criterion: 1-5}, notes, recommendation: 'advance'|'reject', transcript_filename },
  created_at      timestamptz not null default now()
);
create index interviews_app_idx on interviews (application_id);
create index interviews_when_idx on interviews (scheduled_at);

-- ---------- drafts of messages to candidates (nothing is sent in Phase 1) ----------
create table messages (
  id              uuid primary key default gen_random_uuid(),
  application_id  uuid not null references applications (id) on delete cascade,
  kind            text not null default 'rejection',
  subject         text not null default '',
  body            text not null,
  status          message_status not null default 'draft',
  approved_at     timestamptz,
  sent_at         timestamptz,                   -- stays null until an email integration exists
  created_at      timestamptz not null default now()
);

-- ---------- approvals inbox ----------
create table approvals (
  id              uuid primary key default gen_random_uuid(),
  type            approval_type not null,
  status          approval_status not null default 'pending',
  role_id         uuid references roles (id) on delete cascade,
  application_id  uuid references applications (id) on delete cascade,
  jd_version_id   uuid references jd_versions (id) on delete cascade,
  message_id      uuid references messages (id) on delete cascade,
  summary         text not null,
  decided_at      timestamptz,
  note            text,
  created_at      timestamptz not null default now()
);
create index approvals_status_idx on approvals (status);

-- ---------- audit log (every change, who made it and why) ----------
create table audit_events (
  id            uuid primary key default gen_random_uuid(),
  actor_type    actor_type not null default 'human',
  actor_label   text not null default 'Hiring team',
  action        text not null,
  reason        text not null default '',
  entity_type   text,
  entity_id     uuid,
  role_id       uuid references roles (id) on delete set null,
  details       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index audit_created_idx on audit_events (created_at desc);

-- ---------- settings (global pause switch etc.) ----------
create table app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
insert into app_settings (key, value) values ('paused', 'false'::jsonb);

-- ---------- lock everything down: only the API (service role) may touch data ----------
alter table roles          enable row level security;
alter table jd_versions    enable row level security;
alter table criteria       enable row level security;
alter table candidates     enable row level security;
alter table applications   enable row level security;
alter table interviews     enable row level security;
alter table messages       enable row level security;
alter table approvals      enable row level security;
alter table audit_events   enable row level security;
alter table app_settings   enable row level security;
