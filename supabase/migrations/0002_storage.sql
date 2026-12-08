-- Supabase-only: private bucket for resumes. Skip when running against plain Postgres.
insert into storage.buckets (id, name, public, file_size_limit)
values ('resumes', 'resumes', false, 10485760)
on conflict (id) do nothing;
-- No storage policies on purpose: the API uploads with the service role and hands out short-lived signed URLs.
