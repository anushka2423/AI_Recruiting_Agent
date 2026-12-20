-- Naukri is replaced by Indeed as the second source, and found profiles are checked for eligibility and ranked.
delete from sourced_profiles where source = 'naukri';           -- these were labelled sample rows only
alter table sourced_profiles drop constraint if exists sourced_profiles_source_check;
alter table sourced_profiles add constraint sourced_profiles_source_check check (source in ('linkedin', 'indeed'));
alter table sourced_profiles add column if not exists profile_text text not null default '';   -- what the screener reads (no name)
alter table sourced_profiles add column if not exists screening jsonb;                          -- { eligible, score, summary, checks[], criteria_hash }
