-- Hiring Assistant: public job application page.
-- Run after 0004. Anyone with a role's link (/jobs/<role id>) can apply while the role is open.
-- The public page talks to the API only (never to the database directly), and the API never
-- returns anything except the published job description for an open role.

alter table applications add column cover_note text;

-- Looked up when someone applies, so the same email cannot apply twice to one role.
create index candidates_email_idx on candidates (lower(email));

comment on column applications.cover_note is 'Optional note the candidate wrote on the public apply page.';
