import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { logEvent } from '../audit/audit.service.js';
import { sampleBatch } from './sample.js';
import { apifyConfigured, fetchApify } from './apify.js';
import { aiConfigured, env } from '../../config/env.js';
import { criteriaHash, screenResume } from '../../agents/screener/index.js';
import { eligibilityCriteria } from '../../agents/screener/criteria.js';

/** Apify when it is set up for that source; otherwise labelled sample profiles. */
const defaultFetch = async (args) => (apifyConfigured(args.source) ? fetchApify(args) : sampleBatch(args));

const ALL_SOURCES = ['linkedin', 'indeed'];
/** The sources switched on in SOURCING_SOURCES (default: LinkedIn only). Profiles already saved from a switched-off source are kept but hidden. */
export const enabledSources = () => ALL_SOURCES.filter((s) => env.SOURCING_SOURCES.split(',').map((x) => x.trim().toLowerCase()).includes(s));
export const TARGET_ELIGIBLE = 10; // one press keeps looking until this many NEW eligible profiles are found per source...
export const PAGE = 25;            // ...fetching this many profiles per round (LinkedIn search returns 25 a page)...
export const MAX_ROUNDS = 4;       // ...for at most this many rounds, so cost is bounded (about 100 profiles a press)
export const MAX_PER_SOURCE = 300;

const getRoleRow = async (roleId) => {
  const role = unwrap(await supabase().from('roles').select('id, title, must_haves, experience_min, experience_max').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  return role;
};

/**
 * Eligibility first, then ranking: someone missing a must-have is never ranked. Eligible people are ranked by score
 * (best first). People not checked yet come after. Returns the profiles in that order with `rank` 1..n on eligible ones.
 */
export function rankProfiles(profiles) {
  const group = (p) => (p.screening?.eligible === true ? 0 : p.screening ? 2 : 1);
  const sorted = [...profiles].sort((a, b) => group(a) - group(b) || (b.screening?.score ?? 0) - (a.screening?.score ?? 0) || String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
  let n = 0;
  return sorted.map((p) => ({ ...p, rank: p.screening?.eligible === true ? ++n : null }));
}

const shape = (p) => ({
  id: p.id, source: p.source, fullName: p.full_name, headline: p.headline, location: p.location,
  experienceYears: p.experience_years, skills: p.skills, summary: p.summary, profileUrl: p.profile_url,
  isSample: p.is_sample, createdAt: p.created_at,
  screening: p.screening ? { eligible: p.screening.eligible, score: p.screening.score, summary: p.screening.summary, checks: p.screening.checks } : null,
});

/** What eligibility is checked on, for showing next to the list. */
async function criteriaFor(role, deps = {}) {
  const c = await eligibilityCriteria(role, deps);
  return { checked: c.criteria, interview: c.interview, basis: c.basis };
}

export async function listProfiles(roleId) {
  const role = await getRoleRow(roleId);
  const sources = enabledSources();
  const rows = unwrap(await supabase().from('sourced_profiles').select('*').eq('role_id', roleId).in('source', sources).order('created_at', { ascending: false }).order('external_id'));
  const all = rankProfiles(rows.map(shape));
  const profiles = all.filter((p) => p.screening?.eligible === true); // only eligible people are shown
  const counts = Object.fromEntries(sources.map((s) => [s, profiles.filter((p) => p.source === s).length]));
  return { profiles, counts, sources, batchSize: TARGET_ELIGIBLE, criteria: await criteriaFor(role), eligible: profiles.length, total: all.length, unchecked: rows.filter((r) => !r.screening).length };
}

const SCORE_AT_ONCE = 3;

/**
 * Checks the saved profiles that have not been checked against the role's current must-haves (new ones, or all of them
 * after the must-haves change). The screener only reads work and skills, never the name. Returns { checked, failed, skipped }.
 * `skipped` explains why nothing was checked (no must-haves, or the AI is not set up).
 */
export async function screenProfiles(roleId, deps = {}) {
  const role = await getRoleRow(roleId);
  const mustHaves = (await eligibilityCriteria(role, deps)).criteria;
  if (!mustHaves.length) return { checked: 0, failed: 0, skipped: 'Add must-haves to this role to check eligibility.' };
  if (!deps.callModel && !aiConfigured) return { checked: 0, failed: 0, skipped: 'The AI is not configured, so eligibility was not checked.' };
  const hash = criteriaHash(mustHaves);
  const sb = supabase();
  const todo = unwrap(await sb.from('sourced_profiles').select('id, profile_text, headline, summary, skills, screening').eq('role_id', roleId).in('source', enabledSources()))
    .filter((p) => p.screening?.criteria_hash !== hash);
  let checked = 0;
  let failed = 0;
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const p = todo[next++];
      const text = p.profile_text || [p.headline, p.summary, (p.skills || []).join(', ')].filter(Boolean).join('\n');
      try {
        const screening = { ...(await screenResume({ resumeText: text, mustHaves }, deps)), criteria_hash: hash, scored_at: new Date().toISOString() };
        unwrap(await sb.from('sourced_profiles').update({ screening }).eq('id', p.id));
        checked++;
      } catch (err) {
        failed++;
        console.error(`[sourcing] could not check ${p.id}: ${String(err.message).slice(0, 160)}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SCORE_AT_ONCE, todo.length) }, worker));
  return { checked, failed, skipped: '' };
}

const clean = (v) => (typeof v === 'string' ? v.replace(/\u0000/g, '') : v);

/** Saves a batch. If the database refuses the batch, rows are saved one by one so a single bad profile cannot lose the rest. */
async function saveRows(sb, rows) {
  const opts = { onConflict: 'role_id,source,external_id', ignoreDuplicates: true };
  const text = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? v.map(clean) : clean(v)])));
  if (!text.length) return [];
  const bulk = await sb.from('sourced_profiles').upsert(text, opts).select('id');
  if (!bulk.error) return bulk.data;
  const saved = [];
  for (const r of text) {
    const one = await sb.from('sourced_profiles').upsert([r], opts).select('id');
    if (one.error) console.error(`[sourcing] skipped one profile (${one.error.code}): ${one.error.message}`);
    else saved.push(...one.data);
  }
  return saved;
}

/**
 * One press = keep finding profiles, checking each against the role's technical must-haves, until TARGET_ELIGIBLE new
 * eligible ones are found (or MAX_ROUNDS rounds are used). Everything found is saved, eligible or not, and the list is
 * ranked best first. Without the AI no check is possible, so one round is fetched and nothing is ranked.
 */
export async function loadMore(user, roleId, deps = {}) {
  const role = await getRoleRow(roleId);
  const fetchBatch = deps.fetchBatch || defaultFetch;
  const sb = supabase();
  const canCheck = Boolean(deps.callModel || aiConfigured);
  const existing = unwrap(await sb.from('sourced_profiles').select('source, external_id').eq('role_id', roleId));
  const added = {};
  const eligibleAdded = {};
  const checkedCount = {};
  let stopped = 'target';
  for (const source of enabledSources()) {
    const ids = existing.filter((e) => e.source === source).map((e) => e.external_id);
    const existingIds = new Set(ids);
    const newIds = [];
    let eligible = 0;
    added[source] = 0;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const offset = existingIds.size;
      if (offset >= MAX_PER_SOURCE) { if (!added[source]) throw new AppError(409, 'limit_reached', `This role already has ${MAX_PER_SOURCE} profiles from ${source}.`); stopped = 'limit'; break; }
      let batch;
      try { batch = await fetchBatch({ source, role, offset, limit: PAGE, existingIds }); } catch (err) { throw new AppError(502, 'sourcing_failed', err.message); }
      const rows = batch.map((p) => ({
        role_id: roleId, source, external_id: p.externalId, full_name: p.fullName, headline: p.headline ?? '', location: p.location ?? '',
        experience_years: p.experienceYears ?? null, skills: p.skills ?? [], summary: p.summary ?? '', profile_url: p.profileUrl ?? null, is_sample: p.isSample !== false, profile_text: p.profileText ?? '',
      }));
      const saved = await saveRows(sb, rows);
      for (const r of rows) existingIds.add(r.external_id);
      newIds.push(...saved.map((x) => x.id));
      added[source] += saved.length;
      if (!rows.length) { stopped = 'none_left'; break; }
      if (!canCheck) { stopped = 'unchecked'; break; }
      const sc = await screenProfiles(roleId, deps);
      if (sc.skipped) { stopped = 'unchecked'; break; }
      const done = unwrap(await sb.from('sourced_profiles').select('screening').in('id', newIds));
      eligible = done.filter((d) => d.screening?.eligible).length;
      checkedCount[source] = done.filter((d) => d.screening).length;
      if (eligible >= TARGET_ELIGIBLE) break;
      if (round === MAX_ROUNDS - 1) stopped = 'rounds';
    }
    eligibleAdded[source] = eligible;
  }
  await logEvent(user, {
    action: `Found ${Object.values(added).reduce((a, b) => a + b, 0)} more profiles for ${role.title}, ${Object.values(eligibleAdded).reduce((a, b) => a + b, 0)} eligible (${Object.entries(added).map(([k, n]) => `${k} ${n}`).join(', ')})`,
    reason: 'Requested by a person', entityType: 'role', entityId: roleId, roleId,
  });
  return { added, eligibleAdded, checked: checkedCount, stopped, ...(await listProfiles(roleId)) };
}
