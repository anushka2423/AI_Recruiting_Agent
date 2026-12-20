/** The interview that counts for a round: the newest one that was not cancelled. */
export const latestInterview = (app, round) => [...(app.interviews || [])]
  .filter((i) => i.round === round && i.status !== 'cancelled')
  .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];

export const DECIDED_BY = { interviewer: 'the interviewer', ai: 'the AI', human: 'a person (changed the AI answer)' };
export const slotLinkOf = (token) => `${window.location.origin}/schedule/${token}`;
