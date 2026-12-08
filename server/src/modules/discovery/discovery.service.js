import { z } from 'zod';
import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { runActor } from '../../lib/apify.js';
import { apifyConfigured, claudeConfigured, env } from '../../config/env.js';
import { logEvent } from '../audit/audit.service.js';
import { assertNotPaused } from '../settings/settings.service.js';
import { listVersions } from '../jd/jd.service.js';
import {
  AGENT_LABEL, COST_PER_PROFILE_USD, actorId, describeBand, withinBand, explainFit, normalizeItems, planSearch, sanitizeQuery, searchAttempts,
} from '../../agents/profileSuggester/index.js';

export const queryInput = z.object({
  jobTitles: z.array(z.string().trim().min(1).max(100)).min(1).max(5),
  locations: z.array(z.string().trim().min(1).max(100)).max(3).default([]),
  keywords: z.string().trim().max(300).default(''),
  maxResults: z.number().int().min(1).max(50).optional(),
});

async function getRole(roleId) {
  const role = unwrap(await supabase().from('roles').select('*').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  return role;
}

async function approvedVersion(roleId) {
  const approved = (await listVersions(roleId)).find((v) => v.status === 'approved');
  if (!approved) throw new AppError(409, 'jd_not_approved', 'Approve the job description first. Suggestions are based on the approved version.');
  return approved;
}
const approvedBody = async (roleId) => (await approvedVersion(roleId)).body;

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

async function runsToday() {
  const { count, error } = await supabase().from('discovery_searches').select('*', { count: 'exact', head: true }).gte('created_at', startOfToday());
  if (error) throw new AppError(500, 'database_error', error.message);
  return count || 0;
}

/** Everything the role page needs to draw the suggestions panel. */
export async function getDiscovery(roleId) {
  const role = await getRole(roleId);
  const sb = supabase();
  const current = (await listVersions(roleId)).find((v) => v.status === 'approved');
  const [suggestions, searches, used] = await Promise.all([
    sb.from('suggested_profiles').select('*').eq('role_id', roleId).eq('dismissed', false).then(unwrap),
    sb.from('discovery_searches').select('*').eq('role_id', roleId).order('created_at', { ascending: false }).limit(5).then(unwrap),
    runsToday(),
  ]);
  const order = { strong: 0, possible: 1, weak: 2 };
  suggestions.sort((a, b) => order[a.fit] - order[b.fit] || (a.created_at < b.created_at ? 1 : -1));
  return {
    ready: apifyConfigured && claudeConfigured,
    maxResults: env.DISCOVERY_MAX_RESULTS,
    runsToday: used,
    runsPerDay: env.DISCOVERY_MAX_RUNS_PER_DAY,
    costPerProfileUsd: COST_PER_PROFILE_USD,
    experience: describeBand(role.level),
    suggestions,
    searches,
    // Results are kept until the approved job description changes: a new approved version needs a new search.
    searchedForCurrentJd: !!current && searches.some((x) => x.query?.jdVersionId === current.id),
  };
}

/** Step 1: the agent proposes a search from the approved job description. Nothing is sent to Apify. */
export async function planDiscovery(user, roleId) {
  const role = await getRole(roleId);
  const body = await approvedBody(roleId);
  const { query, writer } = await planSearch({ role, body });
  return { query: { ...query, maxResults: env.DISCOVERY_MAX_RESULTS }, writer };
}

const searching = new Set();

/** Try the precise search, then looser ones, until the actor returns people. */
async function findPeople(query, fetchCount) {
  let lastError;
  for (const input of searchAttempts(query, fetchCount)) {
    try {
      const items = await runActor({ actorId: actorId(), input, limit: fetchCount });
      if (items.length) return items;
    } catch (err) {
      if (err.code !== 'apify_input') throw err; // only a rejected search is worth retrying with a looser one
      lastError = err;
    }
  }
  if (lastError) throw new AppError(502, 'apify_input', 'No people matched this search, even when loosened. The job description may be too niche.');
  return [];
}

/** Plan a search from the approved job description and run it straight away: save and rate the people found. */
export async function runDiscovery(user, roleId, given) {
  if (searching.has(roleId)) throw new AppError(409, 'conflict', 'A search for this role is already running.');
  searching.add(roleId);
  try { return await runSearch(user, roleId, given); } finally { searching.delete(roleId); }
}

async function runSearch(user, roleId, given) {
  await assertNotPaused();
  if (!apifyConfigured) throw new AppError(503, 'apify_not_configured', 'Profile search is not set up. Add APIFY_TOKEN to server/.env.');
  const role = await getRole(roleId);
  const version = await approvedVersion(roleId);
  const body = version.body;
  if ((await runsToday()) >= env.DISCOVERY_MAX_RUNS_PER_DAY) {
    throw new AppError(429, 'daily_limit', `The limit of ${env.DISCOVERY_MAX_RUNS_PER_DAY} searches a day is used up. Try again tomorrow.`);
  }

  const input = given || (await planSearch({ role, body })).query;
  const query = { ...sanitizeQuery(input, role), maxResults: Math.min(input.maxResults || env.DISCOVERY_MAX_RESULTS, env.DISCOVERY_MAX_RESULTS), jdVersionId: version.id };
  const sb = supabase();
  const search = unwrap(await sb.from('discovery_searches').insert({ role_id: roleId, query, actor_id: actorId(), status: 'running' }).select().single());

  try {
    // Ask for more than we show: some people will be outside the level's experience band and are dropped.
    const items = await findPeople(query, Math.min(50, query.maxResults * 2));
    const all = normalizeItems(items);
    const found = all.filter((p) => withinBand(p, role.level)).slice(0, query.maxResults);
    const outOfBand = all.length - found.length;
    const known = new Set(unwrap(await sb.from('suggested_profiles').select('profile_url').eq('role_id', roleId)).map((r) => r.profile_url));
    const fresh = found.filter((p) => !known.has(p.profileUrl));
    // People the rater calls a weak match are not shown: they would only be noise.
    const rated = fresh.length ? (await explainFit({ role, body, profiles: fresh })).filter((p) => p.fit !== 'weak') : [];
    if (rated.length) {
      unwrap(await sb.from('suggested_profiles').upsert(rated.map((p) => ({
        role_id: roleId, search_id: search.id, full_name: p.fullName, headline: p.headline, location: p.location,
        profile_url: p.profileUrl, fit: p.fit, reason: p.reason,
      })), { onConflict: 'role_id,profile_url', ignoreDuplicates: true }));
    }
    const cost = Number((items.length * COST_PER_PROFILE_USD).toFixed(4));
    unwrap(await sb.from('discovery_searches').update({ status: 'done', result_count: found.length, new_count: rated.length, est_cost_usd: cost, finished_at: new Date().toISOString() }).eq('id', search.id));
    await logEvent(user, {
      action: `Searched for people who may fit ${role.title}: ${rated.length} new of ${found.length} found`,
      reason: 'Profile suggestions', entityType: 'role', entityId: roleId, roleId, agent: { label: AGENT_LABEL },
      details: { actor: actorId(), query, found: found.length, outOfBand, band: describeBand(role.level), added: rated.length, estCostUsd: cost, startedBy: user?.label },
    });
    return getDiscovery(roleId);
  } catch (err) {
    await sb.from('discovery_searches').update({ status: 'failed', error: String(err.message).slice(0, 300), finished_at: new Date().toISOString() }).eq('id', search.id);
    throw err;
  }
}

export async function dismissSuggestion(user, roleId, id) {
  const row = unwrap(await supabase().from('suggested_profiles').update({ dismissed: true }).eq('id', id).eq('role_id', roleId).select().maybeSingle());
  if (!row) throw notFound('Suggestion');
  return { ok: true };
}
