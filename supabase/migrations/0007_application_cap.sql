-- Hiring Assistant: application cap per role.
-- Run after 0001-0006.
--
-- A role takes `application_cap` applications (100 by default) per intake round. When the round is full the apply
-- page shows "closed" and stays closed until an admin reopens it. Reopening starts a new round: only applications
-- received after `intake_from` count toward the cap (null = count from the beginning).

alter table roles
  add column application_cap        integer not null default 100 check (application_cap between 1 and 100000),
  add column applications_closed_at timestamptz,
  add column intake_from            timestamptz;

comment on column roles.applications_closed_at is 'Set when the cap was reached. Null while the apply page is taking applications.';
comment on column roles.intake_from is 'Start of the current intake round. Applications before this do not count toward the cap.';
