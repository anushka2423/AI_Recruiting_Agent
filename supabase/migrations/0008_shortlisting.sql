-- Hiring Assistant: the shortlisting agent.
-- Run after 0001-0007.
--
--   applications.resume_text    text read from the resume, kept so it is only read once
--   applications.screening      the agent's result: { eligible, score, summary, checks[], criteria_hash, scored_at }
--   applications.shortlist_rank 1 = best, set only while the agent has the person shortlisted
--   applications.manual         true once a person moved the application by hand; the agent then leaves it alone
--   roles.shortlist_size        how many people the agent keeps shortlisted at a time (10)

alter table applications
  add column resume_text    text,
  add column screening      jsonb,
  add column shortlist_rank smallint,
  add column manual         boolean not null default false;

alter table roles
  add column shortlist_size smallint not null default 10 check (shortlist_size between 1 and 100);
