-- The Outlook calendar event created when the candidate picks a time (so the slot is locked on the interviewer's calendar).
alter table interviews add column if not exists calendar_event_id text;
