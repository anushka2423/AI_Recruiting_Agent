-- Profile suggestions (Phase 2, behind a switch that is OFF by default).
-- Stores only public profile fields returned by the search: name, headline, place, link.
-- Never stores photos, contact details or resumes. Deleting a role deletes its suggestions.

create table discovery_searches (
  id            uuid primary key default gen_random_uuid(),
  role_id       uuid not null references roles (id) on delete cascade,
  query         jsonb not null,                       -- what was searched, as approved by a person
  actor_id      text not null,                        -- which Apify actor ran it
  status        text not null default 'running' check (status in ('running', 'done', 'failed')),
  result_count  int not null default 0,
  new_count     int not null default 0,
  est_cost_usd  numeric(8, 4) not null default 0,
  error         text,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index discovery_searches_role_idx on discovery_searches (role_id, created_at desc);

create table suggested_profiles (
  id           uuid primary key default gen_random_uuid(),
  role_id      uuid not null references roles (id) on delete cascade,
  search_id    uuid references discovery_searches (id) on delete set null,
  full_name    text not null,
  headline     text not null default '',
  location     text,
  profile_url  text not null,
  fit          text not null default 'possible' check (fit in ('strong', 'possible', 'weak')),
  reason       text not null default '',
  dismissed    boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (role_id, profile_url)
);
create index suggested_profiles_role_idx on suggested_profiles (role_id);

insert into app_settings (key, value) values ('discovery_enabled', 'false'::jsonb) on conflict (key) do nothing;

alter table discovery_searches enable row level security;
alter table suggested_profiles enable row level security;
