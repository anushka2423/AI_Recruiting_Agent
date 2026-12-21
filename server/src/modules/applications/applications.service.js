import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { canTransition, DIRECT_MOVES } from '../../domain/applicationStates.js';
import { nameFromFilename, safeFilename } from '../../utils/names.js';
import { findContact, resumeText } from '../../utils/resumeContact.js';
import { logEvent } from '../audit/audit.service.js';
import { triggerShortlisting } from '../shortlist/shortlist.service.js';
import { closeShortlistApprovals, requestShortlistApproval } from '../approvals/shortlistApproval.js';
import { assertNotPaused } from '../settings/settings.service.js';
import { sendMail } from '../../lib/mailer.js';
import { renderMail } from '../../domain/mailTemplates.js';

const SELECT = '*, candidate:candidates(*), role:roles(id, title), interviews(*)';

export async function listForRole(roleId) {
  return unwrap(await supabase().from('applications').select(SELECT).eq('role_id', roleId).order('applied_at', { ascending: false }));
}

export async function listAll({ state, roleId, q } = {}) {
  let query = supabase().from('applications').select(SELECT).order('applied_at', { ascending: false });
  if (state) query = query.eq('state', state);
  if (roleId) query = query.eq('role_id', roleId);
  const rows = unwrap(await query);
  return q ? rows.filter((a) => a.candidate.full_name.toLowerCase().includes(q.toLowerCase())) : rows;
}

export async function getApplication(id) {
  const a = unwrap(await supabase().from('applications').select(SELECT).eq('id', id).maybeSingle());
  if (!a) throw notFound('Application');
  return a;
}

/** Add one or more resumes to a role. Allowed at any time, whatever stage other candidates are in. */
export async function addResumes(user, roleId, files) {
  const sb = supabase();
  const role = unwrap(await sb.from('roles').select('id, title, status').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  if (role.status === 'jd_pending') throw new AppError(409, 'jd_not_approved', 'Approve the job description before adding resumes.');

  const existing = unwrap(await sb.from('applications').select('candidate:candidates(full_name)').eq('role_id', roleId));
  const taken = new Set(existing.map((e) => e.candidate.full_name.toLowerCase()));
  const result = { added: [], duplicates: [], failed: [] };

  for (const file of files) {
    const name = nameFromFilename(file.originalname);
    if (taken.has(name.toLowerCase())) { result.duplicates.push(name); continue; }
    const applicationId = randomUUID();
    const path = `${roleId}/${applicationId}/${safeFilename(file.originalname)}`;
    let candidateId;
    try {
      // Contact details are read from the resume when it has them; a person can edit them later.
      const contact = findContact(await resumeText(file.buffer, file.originalname));
      const candidate = unwrap(await sb.from('candidates').insert({ full_name: name, source_channel: 'Resume upload', email: contact.email, phone: contact.phone }).select().single());
      candidateId = candidate.id;
      const up = await sb.storage.from(env.RESUME_BUCKET).upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
      if (up.error) throw new AppError(500, 'storage_error', up.error.message);
      const app = unwrap(await sb.from('applications').insert({
        id: applicationId, role_id: roleId, candidate_id: candidate.id, resume_path: path,
        resume_filename: file.originalname, resume_size_kb: Math.max(1, Math.round(file.size / 1024)),
      }).select().single());
      taken.add(name.toLowerCase());
      result.added.push({ id: app.id, name });
    } catch (err) {
      if (candidateId) await sb.from('candidates').delete().eq('id', candidateId);
      result.failed.push({ name, reason: err.message });
    }
  }
  if (result.added.length) {
    triggerShortlisting(roleId);
    await logEvent(user, {
      action: `Added ${result.added.length} resume${result.added.length > 1 ? 's' : ''} to ${role.title}`,
      reason: 'Added by a person', entityType: 'role', entityId: roleId, roleId, details: { names: result.added.map((a) => a.name) },
    });
  }
  return result;
}

export async function resumeUrl(id) {
  const a = await getApplication(id);
  if (!a.resume_path) throw notFound('Resume');
  const { data, error } = await supabase().storage.from(env.RESUME_BUCKET).createSignedUrl(a.resume_path, 300);
  if (error) throw new AppError(500, 'storage_error', error.message);
  return { url: data.signedUrl, filename: a.resume_filename, expiresInSeconds: 300 };
}

/** Fill email and phone from the stored resume, only where they are still empty. Never overwrites what a person typed. */
export async function fillContactFromResume(id) {
  const a = await getApplication(id);
  const c = a.candidate;
  if ((c.email && c.phone) || !a.resume_path) return { application: a, filled: [] };
  const { data, error } = await supabase().storage.from(env.RESUME_BUCKET).download(a.resume_path);
  if (error || !data) return { application: a, filled: [] };
  const found = findContact(await resumeText(Buffer.from(await data.arrayBuffer()), a.resume_filename || ''));
  const patch = {};
  if (!c.email && found.email) patch.email = found.email;
  if (!c.phone && found.phone) patch.phone = found.phone;
  if (!Object.keys(patch).length) return { application: a, filled: [] };
  unwrap(await supabase().from('candidates').update(patch).eq('id', c.id));
  return { application: await getApplication(id), filled: Object.keys(patch) };
}

const setState = async (id, patch) => unwrap(await supabase().from('applications').update(patch).eq('id', id).select(SELECT).single());

/** Plain moves a person can make from the board or the drawer. Interviews and declines have their own actions. */
export async function moveApplication(user, id, to, reason = '') {
  if (!DIRECT_MOVES.includes(to)) throw new AppError(400, 'use_specific_action', 'That step needs its own action (book an interview, send feedback or decline).');
  const a = await getApplication(id);
  if (!canTransition(a.state, to)) throw new AppError(409, 'invalid_transition', `A candidate in "${a.state}" cannot move to "${to}".`);
  if (to === 'advanced' || to === 'handed_to_humans') await assertNotPaused();
  const updated = await setState(id, { state: to, manual: true, shortlist_rank: null });
  if (to === 'shortlisted') await requestShortlistApproval({ applicationId: id, roleId: a.role_id, name: a.candidate.full_name });
  else await closeShortlistApprovals(id, 'rejected', `Moved to ${to.replaceAll('_', ' ')}`);
  await logEvent(user, {
    action: `Moved ${a.candidate.full_name} to ${to.replaceAll('_', ' ')} for ${a.role.title}`,
    reason: reason || 'You decided', entityType: 'application', entityId: id, roleId: a.role_id, details: { from: a.state, to },
  });
  return updated;
}

/**
 * Decline: the candidate is closed and the decline email is sent straight away. There is no approval step.
 * The returned application carries `mail` ({ sent, reason }) so the screen can say plainly whether it went out.
 */
export async function declineApplication(user, id, reason = '') {
  await assertNotPaused();
  const a = await getApplication(id);
  if (a.state === 'rejected') throw new AppError(409, 'invalid_transition', 'This candidate is already declined.');
  const updated = await setState(id, { state: 'rejected', previous_state: a.state });
  await closeShortlistApprovals(id, 'rejected', 'Declined');
  const mail = await sendDeclineEmail(a);
  await logEvent(user, {
    action: `Declined ${a.candidate.full_name} for ${a.role.title}; ${mail.sent ? 'decline email sent' : `email not sent (${mail.reason})`}`,
    reason: reason || 'You decided', entityType: 'application', entityId: id, roleId: a.role_id, details: { from: a.state, emailed: mail.sent },
  });
  return { ...updated, mail };
}

/** Build the decline email from the chosen template, send it and keep a record. Never throws. */
export async function sendDeclineEmail(a) {
  const sb = supabase();
  try {
    const first = a.candidate.full_name.split(' ')[0];
    const { subject, text } = renderMail('rejection', 1, { first, candidate: a.candidate.full_name, role: a.role.title, company: env.COMPANY_NAME || 'our company' });
    const message = unwrap(await sb.from('messages').insert({ application_id: a.id, kind: 'rejection', subject, body: text, status: 'approved', approved_at: new Date().toISOString() }).select().single());
    if (!a.candidate.email) return { sent: false, reason: 'This candidate has no email address yet.' };
    const r = await sendMail({ to: a.candidate.email, subject, text });
    if (r.sent) unwrap(await sb.from('messages').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', message.id));
    return r;
  } catch (err) {
    return { sent: false, reason: String(err.message).slice(0, 160) };
  }
}

export async function reopenApplication(user, id) {
  const a = await getApplication(id);
  if (a.state !== 'rejected') throw new AppError(409, 'invalid_transition', 'Only declined candidates can be reopened.');
  const sb = supabase();
  const pending = unwrap(await sb.from('approvals').select('id, message_id').eq('application_id', id).eq('status', 'pending').eq('type', 'rejection_message'));
  for (const p of pending) {
    unwrap(await sb.from('approvals').delete().eq('id', p.id));
    if (p.message_id) unwrap(await sb.from('messages').delete().eq('id', p.message_id).eq('status', 'draft'));
  }
  const updated = await setState(id, { state: a.previous_state && a.previous_state !== 'rejected' ? a.previous_state : 'applied', previous_state: null });
  await logEvent(user, {
    action: `Reopened ${a.candidate.full_name} for ${a.role.title}`, reason: 'You changed your mind',
    entityType: 'application', entityId: id, roleId: a.role_id,
  });
  return updated;
}

export async function toggleHold(user, id) {
  const a = await getApplication(id);
  const updated = await setState(id, { on_hold: !a.on_hold });
  await logEvent(user, {
    action: `${updated.on_hold ? 'Put' : 'Took off hold:'} ${a.candidate.full_name}${updated.on_hold ? ' on hold' : ''}`,
    reason: 'You decided', entityType: 'application', entityId: id, roleId: a.role_id,
  });
  return updated;
}

export async function updateCandidate(user, applicationId, patch) {
  const a = await getApplication(applicationId);
  unwrap(await supabase().from('candidates').update(patch).eq('id', a.candidate_id));
  await logEvent(user, { action: `Updated details for ${a.candidate.full_name}`, reason: 'Edited by a person', entityType: 'candidate', entityId: a.candidate_id, roleId: a.role_id });
  return getApplication(applicationId);
}

/** Delete a candidate's application for good: the resume file, their interviews and approvals go with it. The candidate record goes too unless they applied for another role. */
export async function deleteApplication(user, id) {
  const a = await getApplication(id);
  const sb = supabase();
  if (a.resume_path) await sb.storage.from(env.RESUME_BUCKET).remove([a.resume_path]);
  unwrap(await sb.from('applications').delete().eq('id', id));
  const others = unwrap(await sb.from('applications').select('id').eq('candidate_id', a.candidate_id).limit(1));
  if (!others.length) unwrap(await sb.from('candidates').delete().eq('id', a.candidate_id));
  await logEvent(user, {
    action: `Deleted ${a.candidate.full_name} from ${a.role.title}`, reason: 'Deleted by a person', entityType: 'application', entityId: id, roleId: a.role_id, details: { stateWas: a.state },
  });
  return { id };
}
