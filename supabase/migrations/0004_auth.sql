-- Hiring Assistant: sign-in, roles, employees and designations.
-- Run after 0001-0003. Needs Supabase (uses auth.users).
--
-- Model
--   auth.users    Supabase Auth owns email + password.
--   profiles      One row per person who can sign in: name, app_role (admin | employee),
--                 designation, and the interview rounds they can be booked for.
--   designations  Job titles an admin creates and assigns (for example "Engineering Manager").
-- Access: the Express API uses the service-role key and checks the person's profile on every
-- request. Row Level Security is on with NO policies, so the browser keys can read nothing here.

create type app_role as enum ('admin', 'employee');

-- ---------- designations ----------
create table designations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (length(btrim(name)) between 2 and 80),
  created_at  timestamptz not null default now()
);
create unique index designations_name_key on designations (lower(btrim(name)));

-- ---------- profiles (one per signed-in person) ----------
create table profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  full_name         text not null check (length(btrim(full_name)) >= 2),
  email             text not null,
  app_role          app_role not null default 'employee',
  designation_id    uuid references designations (id) on delete restrict,
  -- Interview rounds this person can be booked for: 1 = first interview, 2 = second interview.
  interview_levels  smallint[] not null default '{}'
                    check (interview_levels <@ array[1, 2]::smallint[]),
  active            boolean not null default true,   -- false = cannot sign in; history is kept
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index profiles_email_key on profiles (lower(email));
create index profiles_designation_idx on profiles (designation_id);
create trigger profiles_updated before update on profiles for each row execute function set_updated_at();

-- ---------- interviews are now booked with a person from the team ----------
-- `interviewer` (the name) stays so older rows and the history keep reading well.
alter table interviews add column interviewer_id uuid references profiles (id) on delete set null;
create index interviews_interviewer_idx on interviews (interviewer_id);

-- ---------- lock down ----------
alter table designations enable row level security;
alter table profiles     enable row level security;

-- The first admin is created with `npm run create-admin -w server` (see docs/SETUP.md),
-- because a person needs a password in Supabase Auth before a profile can point at it.
