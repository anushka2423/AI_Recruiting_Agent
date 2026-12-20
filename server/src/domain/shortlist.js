/**
 * Who is shortlisted. Pure functions, so the rules are easy to test.
 *
 * 1. Eligibility first: someone who is missing a must-have is never shortlisted.
 * 2. Then ranking: eligible people are ranked by score and the best `size` are shortlisted.
 * 3. If nobody is eligible, nobody is shortlisted.
 *
 * People moved by hand (`manual`) or on hold are never touched. Manually shortlisted people use up slots.
 * People the agent could not score yet (`screening` missing or unreadable) stay where they are.
 */
const POOL = ['applied', 'shortlisted', 'screened_out'];

export const isScored = (a) => typeof a.screening?.eligible === 'boolean';

const byRank = (a, b) => (b.screening.score ?? 0) - (a.screening.score ?? 0)
  || String(a.applied_at).localeCompare(String(b.applied_at)) // the earlier applicant wins a tie, so the list stays steady
  || String(a.id).localeCompare(String(b.id));

/**
 * Returns one entry per application the agent should change: { id, state, rank }.
 * `rank` is 1..n for shortlisted people and null for everyone else.
 */
export function planShortlist(applications, size) {
  const managed = applications.filter((a) => POOL.includes(a.state) && !a.manual && !a.on_hold);
  const taken = applications.filter((a) => a.state === 'shortlisted' && (a.manual || a.on_hold)).length;
  const slots = Math.max(0, size - taken);

  const eligible = managed.filter((a) => isScored(a) && a.screening.eligible).sort(byRank);
  const top = new Set(eligible.slice(0, slots).map((a) => a.id));
  const rank = new Map(eligible.slice(0, slots).map((a, i) => [a.id, i + 1]));

  const changes = [];
  for (const a of managed) {
    if (!isScored(a)) continue;
    const state = !a.screening.eligible ? 'screened_out' : top.has(a.id) ? 'shortlisted' : 'applied';
    const r = state === 'shortlisted' ? rank.get(a.id) : null;
    if (state !== a.state || (r ?? null) !== (a.shortlist_rank ?? null)) changes.push({ id: a.id, from: a.state, state, rank: r });
  }
  return changes;
}
