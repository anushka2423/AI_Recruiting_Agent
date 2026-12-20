import { createHash } from 'node:crypto';
import { env } from '../../config/env.js';

/**
 * LinkedIn and Indeed search through Apify actors (https://apify.com). Which actor to use and what it expects as
 * input differ from actor to actor, so both are set in server/.env:
 *   APIFY_TOKEN, APIFY_LINKEDIN_ACTOR / APIFY_INDEED_ACTOR (for example "username~actor-name"),
 *   APIFY_LINKEDIN_INPUT / APIFY_INDEED_INPUT (JSON; {{query}} {{location}} {{limit}} are filled in, and {{queryUrl}} {{locationUrl}} are the same but URL-encoded, and {{page}} is the next search page, counting from 1).
 */
const id = (a) => a?.trim().replace('/', '~'); // "user/actor" or "user~actor"
const ACTOR = () => ({ linkedin: id(env.APIFY_LINKEDIN_ACTOR), indeed: id(env.APIFY_INDEED_ACTOR) });
const INPUT = () => ({ linkedin: env.APIFY_LINKEDIN_INPUT, indeed: env.APIFY_INDEED_INPUT });
const DEFAULT_INPUT = '{"searchQuery":"{{query}}","location":"{{location}}","maxItems":{{limit}}}';

export const apifyConfigured = (source) => Boolean(env.APIFY_TOKEN && ACTOR()[source]);

export function buildInput(source, { query, location, limit, page = 1 }, template = INPUT()[source]) {
  const tpl = (template || DEFAULT_INPUT)
    .replaceAll('{{limit}}', String(limit))
    .replaceAll('{{page}}', String(page))
    .replaceAll('{{queryUrl}}', encodeURIComponent(query))
    .replaceAll('{{locationUrl}}', encodeURIComponent(location || ''))
    .replaceAll('{{query}}', JSON.stringify(query).slice(1, -1))
    .replaceAll('{{location}}', JSON.stringify(location || '').slice(1, -1));
  let input;
  try { input = JSON.parse(tpl); } catch { throw new Error(`APIFY_${source.toUpperCase()}_INPUT is not valid JSON.`); }
  // A role without a location leaves "" in lists such as "locations": [""]; actors reject that, so drop empty entries.
  for (const [k, v] of Object.entries(input)) {
    if (Array.isArray(v)) { const kept = v.filter((x) => x !== ''); if (kept.length) input[k] = kept; else delete input[k]; }
  }
  return input;
}

const first = (o, keys) => { for (const k of keys) if (o?.[k] != null && o[k] !== '') return o[k]; return undefined; };
const text = (v) => (v == null ? '' : typeof v === 'object' ? String(first(v, ['text', 'linkedinText', 'name', 'title', 'city']) ?? '') : String(v));
const list = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,|•]/) : []).map((x) => text(typeof x === 'object' ? first(x, ['name', 'title', 'skill']) : x).trim()).filter(Boolean);

const YEAR = 365.25 * 86_400_000;
/** Years of work from the earliest start date in an "experiences" list ("2021-12" or "2021"). */
const yearsFrom = (exps) => {
  const when = (e) => (e?.startDate?.year ? Date.UTC(e.startDate.year, 0) : Date.parse(String(e?.fromDate || '').length === 4 ? `${e.fromDate}-01` : e?.fromDate));
  const starts = (Array.isArray(exps) ? exps : []).map(when).filter(Number.isFinite);
  return starts.length ? Math.max(0, Math.round((Date.now() - Math.min(...starts)) / YEAR)) : undefined;
};

/** Actors name their fields differently; read the common ones. Items without a name or a profile link are skipped. */
export function mapItem(item) {
  const url = first(item, ['profileUrl', 'url', 'link', 'linkedinUrl', 'profile_url']);
  // Indeed resumes are anonymous: "name" is the job title and there is no profile link.
  const indeed = item?.resumeType === 'INDEED_RESUME' || (item?.currentTitle && item?.experiences && !item.firstName && !item.fullName);
  const fullName = indeed
    ? `${text(first(item, ['currentTitle', 'name'])) || 'Candidate'} (Indeed resume)`
    : text(first(item, ['fullName', 'name', 'full_name', 'candidateName'])) || [item.firstName, item.lastName].filter(Boolean).join(' ');
  if (!fullName.trim()) return null;
  const years = first(item, ['experienceYears', 'totalExperience', 'experience_years', 'yearsOfExperience']);
  const n = parseFloat(String(years ?? '').match(/[\d.]+/)?.[0]);
  const exps = [item.experiences, item.experience].find(Array.isArray) ?? []; // Indeed: experiences, LinkedIn (Full mode): experience
  const edu = item.educationText || (Array.isArray(item.education) ? item.education.slice(0, 4).map((e) => [e.degree, e.fieldOfStudy, e.schoolName && `at ${e.schoolName}`].filter(Boolean).join(' ')).filter(Boolean).join('; ') : '');
  const role = (e) => [e.title || e.position, (e.company || e.companyName) && `at ${e.company || e.companyName}`, e.years || e.duration || (e.startDate?.text && `${e.startDate.text} to ${e.endDate?.text || ''}`) || [e.fromDate, e.toDate].filter(Boolean).join(' to ')].filter(Boolean).join(' ');
  const experienceYears = Number.isFinite(n) ? Math.round(n) : yearsFrom(exps) ?? null;
  const company = indeed ? item.currentCompany : item.company; // "title" + "company" (data-slayer) or currentTitle + currentCompany (Indeed)
  const headline = text(first(item, ['headline', 'title', 'position', 'currentDesignation', 'jobTitle', 'currentTitle'])) + (typeof company === 'string' && company ? ` at ${company}` : '');
  const location = text(first(item, ['location', 'city', 'geoLocation', 'currentLocation']));
  const skills = list(first(item, ['skills', 'keySkills', 'topSkills']));
  const summary = text(first(item, ['summary', 'about', 'description', 'snippet']));
  // What the eligibility check reads: work and skills only, no name.
  const profileText = [
    headline && `Headline: ${headline}`,
    experienceYears != null && `Years of experience: ${experienceYears}`,
    skills.length && `Skills: ${skills.join(', ')}`,
    summary && `About: ${summary}`,
    exps.length && `Experience:\n${exps.slice(0, 10).map((e) => `- ${role(e)}${e.description ? `: ${String(e.description).replace(/\s+/g, ' ').slice(0, 250)}` : ''}`).join('\n')}`,
    edu && `Education: ${edu}`,
    list(item.credentials).length && `Certifications: ${list(item.credentials).join(', ')}`,
  ].filter(Boolean).join('\n').slice(0, 4000);
  const id = first(item, ['id', 'profileId', 'publicIdentifier', 'candidateId']) ?? url
    ?? (indeed ? createHash('sha1').update(JSON.stringify([item.currentTitle, item.currentCompany, location, item.skills, exps[0]])).digest('hex').slice(0, 20) : fullName);
  return {
    externalId: String(id),
    fullName: fullName.trim().slice(0, 120),
    headline: headline.slice(0, 200),
    location: location.slice(0, 120),
    experienceYears,
    skills: skills.slice(0, 10),
    summary: (summary || (indeed ? `${exps.length} listed job${exps.length === 1 ? '' : 's'}. ${edu}` : '')).slice(0, 400),
    profileText,
    profileUrl: typeof url === 'string' && /^https?:\/\//.test(url) ? url : null,
    isSample: false,
  };
}

/**
 * Runs the actor and waits for its results. Actors cannot "skip the first N", so more are requested each time and the
 * ones already saved are dropped; `existingIds` are the saved ones. Returns at most `limit` new profiles.
 */
export async function fetchApify({ source, role, offset, limit, existingIds = new Set() }) {
  // The search is by the role's title; eligibility is checked afterwards, so the search stays broad.
  const query = role.title;
  // An actor that can start at a given page ({{page}} in its input) fetches only the next page. One that cannot is asked
  // for everything so far plus the next batch, and the ones already saved are dropped.
  const paged = (INPUT()[source] || '').includes('{{page}}');
  const input = buildInput(source, { query, location: role.location || '', limit: paged ? limit : offset + limit + 5, page: Math.floor(offset / limit) + 1 });
  const res = await fetch(`https://api.apify.com/v2/acts/${encodeURIComponent(ACTOR()[source])}/run-sync-get-dataset-items?timeout=150`, {
    method: 'POST', headers: { Authorization: `Bearer ${env.APIFY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    signal: AbortSignal.timeout(170_000),
  });
  if (!res.ok) throw new Error(`Apify (${source}) answered ${res.status}. Check APIFY_TOKEN and the actor name.`);
  const items = await res.json();
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const p = mapItem(item);
    if (p && !existingIds.has(p.externalId) && !out.some((o) => o.externalId === p.externalId)) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}
