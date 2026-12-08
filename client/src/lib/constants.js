/** Plain-language labels for the database states. The database keeps the PRD's names; the UI speaks to HR. */
export const STATE_LABEL = {
  applied: 'Applied',
  screened_out: 'Set aside',
  shortlisted: 'Shortlisted',
  round1_scheduled: 'First interview booked',
  round1_done: 'First interview done',
  advanced: 'Moved ahead',
  round2_scheduled: 'Second interview booked',
  handed_to_humans: 'Ready for offer',
  rejected: 'Not selected',
};

export const NEXT_STEP = {
  applied: 'Decide whether to shortlist',
  screened_out: 'Review or decline',
  shortlisted: 'Book first interview',
  round1_scheduled: 'Add interview feedback',
  round1_done: 'Your decision is needed',
  advanced: 'Book second interview',
  round2_scheduled: 'Record your decision',
  handed_to_humans: 'With you to make an offer',
  rejected: 'Closed',
};

/** Kanban columns -> the states that live in them. */
export const KANBAN = [
  { key: 'applied', title: 'Applied', sub: 'Decide who to shortlist', dot: 'var(--ink-4)', states: ['applied', 'screened_out'], hint: 'Drop to move back to Applied' },
  { key: 'shortlisted', title: 'Shortlisted', sub: 'Ready to book', dot: 'var(--accent)', states: ['shortlisted'], hint: 'Drop to shortlist' },
  { key: 'interview', title: 'First interview', sub: 'Interviews and feedback', dot: 'var(--ink)', states: ['round1_scheduled', 'round1_done'], hint: 'Drop to book a first interview' },
  { key: 'second', title: 'Second round', sub: 'Schedule and hold the second interview', dot: 'var(--ok)', states: ['advanced', 'round2_scheduled'], hint: 'Needs interview feedback and your approval' },
  { key: 'closed', title: 'Closed', sub: 'Declined', dot: 'var(--bad)', states: ['rejected'], hint: 'Drop to decline (the email waits for your approval)' },
];

export const STAGE4 = ['Job description', 'Applicants', 'First interview', 'Decision'];
export const INTERVIEW_STATES = ['round1_scheduled', 'round1_done', 'advanced', 'round2_scheduled', 'handed_to_humans'];

export const tone = (state) => ({ advanced: 'ok', handed_to_humans: 'ok', shortlisted: 'warn', rejected: 'bad', round1_done: 'warn' }[state] || '');

/** Where a role is in the four-step track, worked out from its applicants. */
export function roleStage(role) {
  const c = role.applicationCounts || {};
  const n = (...s) => s.reduce((a, k) => a + (c[k] || 0), 0);
  if (!role.jdApproved) return 0;
  if (n('advanced', 'round2_scheduled', 'handed_to_humans')) return 3;
  if (n('round1_scheduled', 'round1_done')) return 2;
  return 1;
}

/** Teams (ventures) of the group, from pragyaa.io/about. Keep in step with server/src/domain/teams.js. */
/** People who reached the offer stage leave the board and appear in the role's Selected tab. */
export const SELECTED_STATES = ['handed_to_humans'];

export const TEAMS = ['Consulting', 'LegalGraph AI', 'allNeurons AI', 'AI Education', 'AI Community', 'AI Evaluation'];

/** Who can be picked as the interviewer for each round. */
export const INTERVIEWERS = { 1: ['Tejaswi'], 2: ['Muktida', 'Neeraj'] };
