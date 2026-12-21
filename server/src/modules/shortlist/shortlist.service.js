import { env } from '../../config/env.js';
import { aiConfigured } from '../../config/env.js';
import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { planShortlist, isScored } from '../../domain/shortlist.js';
import { criteriaHash, parseMustHaves, screenResume } from '../../agents/screener/index.js';
import { eligibilityCriteria } from '../../agents/screener/criteria.js';
import { screenAnswers } from '../../agents/screener/answers.js';
import { resumeText } from '../../utils/resumeContact.js';
import { requestShortlistApproval } from '../approvals/shortlistApproval.js';
import { logEvent } from '../audit/audit.service.js';

const AGENT = { label: 'Shortlisting agent' };
const COLS = 'id, role_id, state, manual, on_hold, applied_at, resume_path, resume_filename, resume_text, screening, answers, shortlist_rank, candidate:candidates(full_name)';
const SCORE_AT_ONCE = 3;
const ANSWERS_CHECK = 'Application answers';

/** Fold the check of the applicant's answers into the screening: answers that are wrong or off topic make the person not eligible. */
export function withAnswerCheck(screening, result) {
  const checks = (screening.checks || []).filter((c) => c.requirement !== ANSWERS_CHECK && !String(c.requirement).startsWith(`${ANSWERS_CHECK}:`));
  const resumeOk = checks.every((c) => c.met);
  if (!result.ok) checks.push({ requirement: `${ANSWERS_CHECK}: ${result.issues.map((i) => `"${i.prompt}" - ${i.problem}`).join('; ')}`.slice(0, 500), met: false, evidence: '' });
  return { ...screening, checks, eligible: resumeOk && result.ok, answers: { ok: result.ok, issues: result.issues }, answers_checked: true };
}

/** One run per role at a time. A run that is asked for while another is going runs once more right after it. */
const running = new Map(); // roleId -> { again: boolean, done: Promise }

/** Read the resume once and keep the text. Returns '' if it cannot be read (scanned PDF, old .doc, no file). */
async function textOf(app) {
  if (app.resume_text) return app.resume_text;
  if (!app.resume_path) return '';
  const { data, error } = await supabase().storage.from(env.RESUME_BUCKET).download(app.resume_path);
  if (error || !data) return '';
  const text = (await resumeText(Buffer.from(await data.arrayBuffer()), app.resume_filename || '')).trim();
  if (text) await supabase().from('applications').update({ resume_text: text }).eq('id', app.id);
  return text;
}

/** Score the people who have not been scored against the current must-haves. Returns how many could not be read or scored. */
async function scorePending(apps, mustHaves, hash, deps) {
  const todo = apps.filter((a) => !a.manual && !a.on_hold && ['applied', 'shortlisted', 'screened_out'].includes(a.state)
    && (a.screening?.criteria_hash !== hash || (a.answers?.length && !a.screening?.answers_checked && a.screening?.status !== 'unreadable')));
  let failed = 0;
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const a = todo[next++];
      try {
        // Already scored on the resume, only the answers still need a look.
        if (a.screening?.criteria_hash === hash && typeof a.screening.eligible === 'boolean') {
          a.screening = withAnswerCheck(a.screening, await screenAnswers(a.answers, deps));
          unwrap(await supabase().from('applications').update({ screening: a.screening }).eq('id', a.id));
          continue;
        }
        const text = await textOf(a);
        if (text.length < 50) { // unreadable: leave the person where they are for a human to read
          a.screening = { status: 'unreadable', criteria_hash: hash, scored_at: new Date().toISOString() };
          failed++;
        } else {
          a.screening = { ...(await screenResume({ resumeText: text, mustHaves }, deps)), criteria_hash: hash, scored_at: new Date().toISOString() };
          if (a.answers?.length) a.screening = withAnswerCheck(a.screening, await screenAnswers(a.answers, deps));
        }
        unwrap(await supabase().from('applications').update({ screening: a.screening }).eq('id', a.id));
      } catch (err) {
        failed++;
        console.error(`[shortlist] could not score ${a.id}: ${String(err.message).slice(0, 160)}`);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(SCORE_AT_ONCE, todo.length) }, worker));
  return failed;
}

async function runOnce(roleId, deps) {
  const sb = supabase();
  const role = unwrap(await sb.from('roles').select('id, title, must_haves, shortlist_size, experience_min, experience_max').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  if (!parseMustHaves(role.must_haves).length) throw new AppError(409, 'no_must_haves', 'Add must-haves to this role first. The agent shortlists by them.');
  if (!deps?.callModel && !aiConfigured) throw new AppError(503, 'ai_not_configured', 'The AI is not configured. Set FOUNDRY_API_KEY.');

  // Eligibility is judged on what a resume can show (skills, tools, experience); soft must-haves are left for the interview.
  const mustHaves = (await eligibilityCriteria(role, deps)).criteria;
  const apps = unwrap(await sb.from('applications').select(COLS).eq('role_id', roleId));
  const hash = criteriaHash(mustHaves);
  const unscored = await scorePending(apps, mustHaves, hash, deps);

  const changes = planShortlist(apps, role.shortlist_size);
  const byId = new Map(apps.map((a) => [a.id, a]));
  for (const c of changes) {
    const a = byId.get(c.id);
    unwrap(await sb.from('applications').update({ state: c.state, shortlist_rank: c.rank }).eq('id', c.id));
    if (c.state === a.state) continue; // only the rank changed
    if (c.state === 'shortlisted') await requestShortlistApproval({ applicationId: c.id, roleId, name: a.candidate?.full_name || 'A candidate', rank: c.rank, score: a.screening.score });
    const name = a.candidate?.full_name || 'A candidate';
    const why = c.state === 'shortlisted' ? `Eligible and ranked ${c.rank} of ${role.shortlist_size}`
      : c.state === 'screened_out' ? `Missing: ${(a.screening.checks || []).filter((k) => !k.met).map((k) => k.requirement).join(', ') || 'a must-have'}`
        : c.from === 'shortlisted' ? 'Eligible, but others now rank higher' : 'Now meets every must-have';
    await logEvent(null, {
      agent: AGENT, action: `Moved ${name} to ${c.state.replaceAll('_', ' ')} for ${role.title}`, reason: why,
      entityType: 'application', entityId: c.id, roleId, details: { from: c.from, to: c.state, rank: c.rank, score: a.screening.score },
    });
  }
  const scored = apps.filter(isScored);
  return {
    shortlisted: changes.filter((c) => c.state === 'shortlisted').length,
    moved: changes.filter((c) => c.state !== c.from).length,
    notEligible: scored.filter((a) => !a.screening.eligible).length,
    couldNotRead: unscored,
  };
}

/** Score new applicants, rank everyone who is eligible, and keep the best few shortlisted. Safe to call any number of times. */
export async function runShortlisting(roleId, deps) {
  const current = running.get(roleId);
  if (current) { current.again = true; return current.done; }
  const state = { again: false };
  state.done = (async () => {
    try {
      let result = await runOnce(roleId, deps);
      while (state.again) { state.again = false; result = await runOnce(roleId, deps); }
      return result;
    } finally { running.delete(roleId); }
  })();
  running.set(roleId, state);
  return state.done;
}

/** Fire and forget, for after a new application arrives. Never throws: the applicant must not see a failure. */
export function triggerShortlisting(roleId) {
  runShortlisting(roleId).catch((err) => console.error(`[shortlist] run for role ${roleId} failed: ${String(err.message).slice(0, 160)}`));
}
