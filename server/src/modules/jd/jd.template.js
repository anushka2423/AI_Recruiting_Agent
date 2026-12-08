import { env } from '../../config/env.js';

/**
 * Fallback JD draft: a deterministic template filled from the role brief, used only when the
 * JD Writer agent (agents/jdWriter) cannot run. A person edits it, then approves it.
 */
export function buildJdBody(role) {
  const must = (role.must_haves || '').split(',').map((s) => s.trim()).filter(Boolean);
  const company = env.COMPANY_NAME?.trim();
  return {
    headline: `${role.title} | ${role.location}`,
    tagline: [company, role.location].filter(Boolean).join(' | '),
    introTitle: `What Is ${/^[aeiou]/i.test(role.title) ? 'an' : 'a'} ${role.title}${company ? ` at ${company}` : ''}?`,
    intro: [
      `We are hiring a ${role.level} ${role.title} for our ${role.team} team, based in ${role.location}.`,
      'You will own the day-to-day work of your area and help the team grow with clear thinking, steady ownership and plain communication.',
    ],
    responsibilities: [
      `Own the daily work of your area in ${role.team}, from planning to delivery.`,
      'Keep schedules, budgets and reports clear as the business grows.',
      'Coach teammates and review plans with the hiring manager.',
    ],
    mustHaves: must,
    goodToHave: [],
    mindset: {
      intro: 'We care less about where you studied and more about how you think. We want people who:',
      points: ['Ask why before how.', 'Speak up early when something is stuck.', 'Take ownership instead of waiting to be told what to do.'],
      closing: [],
    },
  };
}

/** Fallback criteria when the JD Writer is unavailable. Weighted criteria add up to 100; the knock-out is pass or fail (weight 0). */
export function buildCriteria(role) {
  const must = (role.must_haves || '').split(',').map((s) => s.trim()).filter(Boolean);
  const names = must.length ? must : ['Relevant experience'];
  const share = Math.floor(100 / names.length);
  const rows = names.map((name, i) => ({
    name, weight: share + (i === 0 ? 100 - share * names.length : 0),
    evidence_signals: 'Evidence from the resume or interview', is_knockout: false, position: i,
  }));
  rows.push({ name: 'Can join within 60 days', weight: 0, evidence_signals: 'A simple yes/no check', is_knockout: true, position: names.length });
  return rows;
}
