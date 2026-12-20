-- Hiring Assistant: profile sourcing, interviewer sign-in, auto-proposed interview slots, AI interview decisions.
-- Run after 0001-0008. Run the three "alter type" lines first, on their own, then the rest.

alter type app_role add value if not exists 'interviewer';
alter type approval_type add value if not exists 'interview_decision';
alter type interview_status add value if not exists 'awaiting_interviewer';
alter type interview_status add value if not exists 'awaiting_candidate';
-- (end of the lines to run first)

-- ---------- interviewers ----------
-- An interviewer only sees the roles and interviews assigned to them, unless an admin gives approval access:
-- then they see everything and can approve.
alter table profiles add column approval_access boolean not null default false;

-- ---------- interviews: auto slots and decisions ----------
alter table interviews
  alter column scheduled_at drop not null,           -- empty until the candidate picks a slot
  add column proposed_slots   jsonb not null default '[]'::jsonb,  -- ["2026-01-05T04:30:00Z", ...]
  add column slot_token       text unique,           -- the candidate's private link
  add column slots_sent_at    timestamptz,
  add column requested_by     text,
  add column ai_decision      jsonb,                 -- { decision, reasoning, strengths[], concerns[], at, transcript{filename,path} }
  add column decision         text check (decision in ('advance', 'reject')),
  add column decision_by      text check (decision_by in ('interviewer', 'ai', 'human')),
  add column decision_reasoning text,
  add column decision_status  text check (decision_status in ('submitted', 'approved', 'rejected')),
  add column decided_at       timestamptz;
create index interviews_token_idx on interviews (slot_token);

alter table approvals add column interview_id uuid references interviews (id) on delete cascade;

-- ---------- sourced profiles (LinkedIn and Naukri) ----------
create table sourced_profiles (
  id               uuid primary key default gen_random_uuid(),
  role_id          uuid not null references roles (id) on delete cascade,
  source           text not null check (source in ('linkedin', 'naukri')),
  external_id      text not null,
  full_name        text not null,
  headline         text not null default '',
  location         text not null default '',
  experience_years int,
  skills           text[] not null default '{}',
  summary          text not null default '',
  profile_url      text,
  is_sample        boolean not null default true,     -- true until a real data provider is connected
  created_at       timestamptz not null default now(),
  unique (role_id, source, external_id)
);
create index sourced_profiles_role_idx on sourced_profiles (role_id, source, created_at);
alter table sourced_profiles enable row level security;
