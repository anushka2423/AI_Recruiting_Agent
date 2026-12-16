-- Hiring Assistant: the revamped "New role" flow.
-- Run after 0001-0005.
--
--   roles          + experience range in years, how the JD was made, and the applicant questions
--   applications   + answers: what the applicant replied to the role's questions
--
-- The company branch is a fixed list in the code (server/src/domain/teams.js). A role stores the chosen branch
-- in `roles.team`, and `level` is worked out from the experience range, so the job description writer, the
-- profile finder and older roles keep working unchanged.

alter table roles
  add column experience_min        smallint check (experience_min between 0 and 40),
  add column experience_max        smallint check (experience_max between 0 and 40),
  add column jd_source             text not null default 'written' check (jd_source in ('written', 'uploaded')),
  -- [{ id, prompt, kind: short|long|yes_no|choice, required, options[] }], shown on the public apply page
  add column screening_questions   jsonb not null default '[]'::jsonb,
  add constraint roles_experience_order check (experience_max is null or experience_min is null or experience_max >= experience_min);

-- A snapshot of each question with the answer given: [{ id, prompt, kind, answer }].
alter table applications add column answers jsonb not null default '[]'::jsonb;
