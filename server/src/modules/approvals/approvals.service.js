import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { logEvent } from '../audit/audit.service.js';
import { assertNotPaused } from '../settings/settings.service.js';
import { closeShortlistApprovals, syncShortlistApprovals } from './shortlistApproval.js';
import { declineApplication, getApplication, moveApplication, reopenApplication, sendDeclineEmail } from '../applications/applications.service.js';

const SELECT = '*, role:roles(*), application:applications(id, state, candidate:candidates(full_name)), message:messages(id, subject, body, status), interview:interviews(id, round, decision, decision_by, decision_reasoning, ai_decision, scorecard)';

export async function listApprovals({ status = 'pending' } = {}) {
  if (status === 'pending') await syncShortlistApprovals();
  return unwrap(await supabase().from('approvals').select(SELECT).eq('status', status).order('created_at', { ascending: false }));
}

async function getPending(id) {
  const a = unwrap(await supabase().from('approvals').select(SELECT).eq('id', id).maybeSingle());
  if (!a) throw notFound('Approval');
  if (a.status !== 'pending') throw new AppError(409, 'already_decided', 'This has already been decided.');
  return a;
}

const decide = (user, id, status, note) => supabase().from('approvals')
  .update({ status, decided_at: new Date().toISOString(), note: note ?? null }).eq('id', id).then(unwrap);

export async function approve(user, id) {
  await assertNotPaused();
  const a = await getPending(id);
  const sb = supabase();

  if (a.type === 'jd') {
    const v = unwrap(await sb.from('jd_versions').select('*').eq('id', a.jd_version_id).single());
    unwrap(await sb.from('jd_versions').update({ status: 'superseded' }).eq('role_id', v.role_id).eq('status', 'approved'));
    unwrap(await sb.from('jd_versions').update({ status: 'approved', approved_at: new Date().toISOString() }).eq('id', v.id));
    unwrap(await sb.from('roles').update({ status: 'open' }).eq('id', v.role_id).eq('status', 'jd_pending'));
    await logEvent(user, { action: `Approved job description (version ${v.version}) for ${a.role.title}`, reason: 'You approved it', entityType: 'jd_version', entityId: v.id, roleId: v.role_id });
  } else if (a.type === 'rejection_message') {
    // Older decline emails that were still waiting: approving sends them now. New declines are sent at once.
    const full = await getApplication(a.application_id);
    const m = await sendDeclineEmail(full);
    unwrap(await sb.from('messages').update({ status: m.sent ? 'sent' : 'approved', approved_at: new Date().toISOString(), ...(m.sent ? { sent_at: new Date().toISOString() } : {}) }).eq('id', a.message_id));
    await logEvent(user, {
      action: `Sent the decline email to ${a.application.candidate.full_name}`, reason: m.sent ? 'You approved it' : `You approved it. Not sent: ${m.reason}`,
      entityType: 'message', entityId: a.message_id, roleId: a.role_id,
    });
  } else if (a.type === 'interview_decision') {
    await applyInterviewDecision(user, a);
  } else if (a.type === 'shortlist') {
    await logEvent(user, { action: `Approved the shortlist for ${a.application.candidate.full_name}`, reason: 'You approved it', entityType: 'application', entityId: a.application_id, roleId: a.role_id });
  }
  await decide(user, id, 'approved');
  return { id, status: 'approved' };
}

/** An approved interview decision: "move ahead" moves the candidate on, "do not move ahead" declines them. */
async function applyInterviewDecision(user, a) {
  const i = unwrap(await supabase().from('interviews').select('id, round, decision, decision_by').eq('id', a.interview_id).single());
  const app = await getApplication(a.application_id);
  const by = { ai: 'AI recommendation', human: 'person, after the AI', interviewer: 'interviewer' }[i.decision_by] || 'interviewer';
  if (i.decision === 'advance') {
    const from = i.round === 1 ? 'round1_done' : 'round2_scheduled';
    if (app.state === from) await moveApplication(user, app.id, i.round === 1 ? 'advanced' : 'handed_to_humans', `Approved (${by})`);
  } else if (app.state !== 'rejected') {
    await declineApplication(user, app.id, `Approved: do not move ahead (${by})`);
  }
  unwrap(await supabase().from('interviews').update({ decision_status: 'approved', decided_at: new Date().toISOString() }).eq('id', i.id));
}

/** "Do not send": for a decline email this puts the candidate back where they were. */
export async function reject(user, id, note) {
  const a = await getPending(id);
  if (a.type === 'rejection_message') {
    await reopenApplication(user, a.application_id);
  } else if (a.type === 'interview_decision') {
    // Not approved: the candidate stays where they are for a person to decide by hand.
    unwrap(await supabase().from('interviews').update({ decision_status: 'rejected', decided_at: new Date().toISOString() }).eq('id', a.interview_id));
    await logEvent(user, { action: `Did not approve the interview decision for ${a.application.candidate.full_name}`, reason: note || 'A person will decide', entityType: 'application', entityId: a.application_id, roleId: a.role_id });
  } else if (a.type === 'shortlist') {
    // Not approved: the person goes back to Applied (not shortlisted) and the agent leaves them there.
    await closeShortlistApprovals(a.application_id, 'rejected', note || 'Shortlist not approved');
    if (a.application.state === 'shortlisted') await moveApplication(user, a.application_id, 'applied', note || 'Shortlist not approved');
  } else if (a.type === 'jd') {
    // Only allowed when an approved version is already live ("keep the current version").
    const live = unwrap(await supabase().from('jd_versions').select('id').eq('role_id', a.role_id).eq('status', 'approved').limit(1));
    if (!live.length) throw new AppError(409, 'no_live_version', 'There is no live version to keep. Edit this draft and approve it instead.');
    unwrap(await supabase().from('jd_versions').update({ status: 'superseded' }).eq('id', a.jd_version_id));
    await logEvent(user, { action: `Kept the current job description for ${a.role.title}`, reason: note || 'New version not approved', entityType: 'jd_version', entityId: a.jd_version_id, roleId: a.role_id });
  }
  await decide(user, id, 'rejected', note);
  return { id, status: 'rejected' };
}

export async function approveAll(user) {
  await assertNotPaused();
  // Shortlist approvals are left out: each one opens the first-interview form, so they are approved one by one.
  const pending = (await listApprovals()).filter((a) => a.type !== 'shortlist');
  const done = [];
  for (const a of pending) done.push(await approve(user, a.id));
  return done;
}
