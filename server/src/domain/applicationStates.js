/**
 * Candidate state machine (PRD: "every candidate sits in exactly one state").
 * Pure data + functions so it is trivial to unit test and to reuse when automation arrives.
 */
export const STATES = [
  'applied', 'screened_out', 'shortlisted', 'round1_scheduled', 'round1_done',
  'advanced', 'rejected', 'round2_scheduled', 'handed_to_humans',
];

export const TRANSITIONS = {
  applied: ['shortlisted', 'screened_out', 'rejected'],
  screened_out: ['applied', 'rejected'],
  shortlisted: ['applied', 'round1_scheduled', 'rejected'],
  round1_scheduled: ['round1_done', 'rejected'],
  round1_done: ['advanced', 'rejected'],
  advanced: ['round2_scheduled', 'rejected'],
  round2_scheduled: ['handed_to_humans', 'rejected'],
  handed_to_humans: ['rejected'],
  rejected: [], // only "reopen" leaves this state
};

/** States that can be reached through the plain "move" endpoint. The rest need their own action. */
export const DIRECT_MOVES = ['applied', 'shortlisted', 'advanced', 'handed_to_humans'];

export const canTransition = (from, to) => (TRANSITIONS[from] || []).includes(to);
