import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { logEvent } from '../audit/audit.service.js';
import { assertNotPaused } from '../settings/settings.service.js';
import { reopenApplication } from '../applications/applications.service.js';

const SELECT = '*, role:roles(id, title), application:applications(id, candidate:candidates(full_name)), message:messages(id, subject, body, status)';

export async function listApprovals({ status = 'pending' } = {}) {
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
    unwrap(await sb.from('messages').update({ status: 'approved', approved_at: new Date().toISOString() }).eq('id', a.message_id));
    await logEvent(user, {
      action: `Approved the decline email to ${a.application.candidate.full_name}`,
      reason: 'You approved it. Sending is not enabled yet, so nothing was emailed.',
      entityType: 'message', entityId: a.message_id, roleId: a.role_id,
    });
  }
  await decide(user, id, 'approved');
  return { id, status: 'approved' };
}

/** "Do not send": for a decline email this puts the candidate back where they were. */
export async function reject(user, id, note) {
  const a = await getPending(id);
  if (a.type === 'rejection_message') {
    await reopenApplication(user, a.application_id);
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
  const pending = await listApprovals();
  const done = [];
  for (const a of pending) done.push(await approve(user, a.id));
  return done;
}
