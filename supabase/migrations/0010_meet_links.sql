-- Interviewers' Google Meet links. The link is chosen when the interviewer approves the times and is saved on the
-- interview (interviews.video_link, which already exists). `profiles.meet_link` is the default to pre-fill.
alter table profiles add column meet_link text check (meet_link is null or meet_link ~* '^https://meet\.google\.com/');
