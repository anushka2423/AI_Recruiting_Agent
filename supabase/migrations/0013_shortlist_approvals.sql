-- People who become shortlisted wait in the Approvals inbox. Approving opens the first-interview form;
-- not approving moves them back to Applied (not shortlisted).
-- Run this once in the Supabase SQL editor. Existing shortlisted people get an approval the next time Approvals is opened.
alter type approval_type add value if not exists 'shortlist';
