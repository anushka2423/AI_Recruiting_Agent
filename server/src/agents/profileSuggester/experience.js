/**
 * Experience bands per role level, in years. The actor gives no total years of experience, so we judge from what
 * a public profile does show: how senior the title reads, years the person states in their own summary, and how long
 * they have been in their current role. Deterministic on purpose: this decides who is shown at all.
 */
export const BANDS = { Junior: [1, 3], Mid: [3, 6], Senior: [4, 8], Lead: [7, 15] };
export const bandFor = (level) => BANDS[level] || null;

/** How senior a job title reads: 'junior' | 'mid' | 'senior' | 'lead' | 'exec' | null (cannot tell). */
export function titleLevel(title) {
  const t = String(title || '').toLowerCase();
  if (/\b(head of|director|vp|vice president|chief|cto|ceo|coo|founder|co-founder|president|partner|owner)\b/.test(t)) return 'exec';
  if (/\b(lead|staff|principal|architect|manager|distinguished)\b/.test(t)) return 'lead';
  if (/\b(senior|sr\.?)\b|\b(sde|swe|software engineer|software developer|engineer|developer)\s*[-–]?\s*(3|iii|iv|4|5)\b|\bsde\s?[-–]?\s?(3|iii|iv)\b/.test(t)) return 'senior';
  if (/\b(sde|swe|software engineer|software developer|engineer|developer)\s*[-–]?\s*(2|ii)\b|\bsde\s?[-–]?\s?(2|ii)\b/.test(t)) return 'mid';
  if (/\b(intern|trainee|junior|jr\.?|graduate|fresher|entry[- ]level|apprentice)\b|\b(sde|swe|engineer|developer)\s*[-–]?\s*(1|i)\b/.test(t)) return 'junior';
  return null;
}

/** Biggest "N years of experience" the person states about themselves, or null. */
export function statedYears(text) {
  const s = String(text || '').toLowerCase();
  const found = [];
  for (const m of s.matchAll(/(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?years?\s+(?:of\s+)?(?:\w+\s+){0,3}?experience/g)) found.push(Number(m[1]));
  for (const m of s.matchAll(/(?:over|more than|with|having)\s+(\d{1,2})\s*\+?\s*years/g)) found.push(Number(m[1]));
  return found.length ? Math.max(...found) : null;
}

const ALLOWED = {
  Junior: ['junior', null],
  Mid: ['junior', 'mid', null],
  Senior: ['mid', 'senior', null],
  Lead: ['senior', 'lead', null],
};

/** True when nothing on the profile puts the person clearly outside the level's experience band. */
export function withinBand(profile, level) {
  const band = bandFor(level);
  if (!band) return true;
  const [min, max] = band;
  const lvl = titleLevel(profile.title);
  if (!(ALLOWED[level] || []).includes(lvl)) return false;
  const stated = statedYears(profile.summary);
  if (stated !== null && (stated > max || stated < min - 1)) return false;
  if (Number.isFinite(profile.tenureYears) && profile.tenureYears > max) return false; // total experience is at least this
  return true;
}

export const describeBand = (level) => { const b = bandFor(level); return b ? `${b[0]} to ${b[1]} years` : null; };
