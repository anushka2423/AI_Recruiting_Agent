import { env } from '../../config/env.js';

/**
 * The only file that knows the shape of the Apify actor's input and output.
 * Written for data-slayer/linkedin-people-search. To use another actor (APIFY_ACTOR_ID), change this file only.
 */
export const COST_PER_PROFILE_USD = 0.004;

export function toActorInput(query, maxResults) {
  const input = { max_results: maxResults };
  if (query.keywords) input.keywords = query.keywords;
  if (query.jobTitles?.length) input.job_title = query.jobTitles;
  if (query.locations?.length) input.location = query.locations;
  return input;
}

/**
 * The actor's job-title filter only accepts titles LinkedIn knows, and fails the whole run on an unknown one.
 * So try the precise search first, then fall back to looser ones: titles as free-text keywords, then titles only.
 */
export function searchAttempts(query, maxResults) {
  const titles = query.jobTitles || [];
  const places = query.locations?.length ? { location: query.locations } : {};
  const words = (a) => a.filter(Boolean).join(' ').slice(0, 480);
  return [
    toActorInput(query, maxResults),
    { max_results: maxResults, keywords: words([titles.join(' '), query.keywords]), ...places },
    { max_results: maxResults, keywords: words([titles[0]]), ...places },
  ];
}

/** Years in the current role: from the actor's tenure field, else from the start month and year. */
function tenureOf(it) {
  if (Number.isFinite(Number(it.tenure_years)) && it.tenure_years !== null && it.tenure_years !== '') return Number(it.tenure_years);
  const y = Number(it.started_on?.year);
  if (!Number.isFinite(y) || y < 1980) return null;
  const months = (new Date().getFullYear() - y) * 12 + (new Date().getMonth() + 1 - (Number(it.started_on?.month) || 1));
  return months >= 0 ? Math.round((months / 12) * 10) / 10 : null;
}

const trim = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Public LinkedIn profile links only: https, linkedin.com/in/… */
export function safeProfileUrl(raw) {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== 'https:' || !/^([a-z]{2,3}\.)?linkedin\.com$/i.test(u.hostname) || !/^\/in\/[^/]+/i.test(u.pathname)) return null;
    return `https://www.linkedin.com${u.pathname.replace(/\/$/, '')}`;
  } catch { return null; }
}

/** Keep only the public fields we need. Photos and everything else in the actor's output are dropped. */
export function normalizeItems(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const profileUrl = safeProfileUrl(it.profile_url);
    const fullName = trim(it.full_name || [it.first_name, it.last_name].filter(Boolean).join(' '), 120);
    if (!profileUrl || !fullName || seen.has(profileUrl)) continue;
    seen.add(profileUrl);
    const title = trim(it.title, 150);
    const company = trim(it.company, 150);
    out.push({
      fullName, profileUrl, title, company,
      headline: [title, company].filter(Boolean).join(' at '),
      location: trim(it.location, 150) || null,
      summary: trim(it.summary, 500),
      tenureYears: tenureOf(it),
    });
  }
  return out;
}

export const actorId = () => env.APIFY_ACTOR_ID;
