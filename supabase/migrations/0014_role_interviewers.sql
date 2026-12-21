-- HR picks, while creating a role, who takes the first and the second interview.
-- One person can take both. Approvals use these as the default and can change them.
-- Run this once in the Supabase SQL editor.
alter table roles
  add column if not exists interviewer1_id uuid references profiles (id) on delete set null,
  add column if not exists interviewer2_id uuid references profiles (id) on delete set null;
