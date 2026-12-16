import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { logEvent } from '../audit/audit.service.js';
import { writeJd } from '../../agents/jdWriter/index.js';
import { draftEvent } from '../../agents/jdWriter/audit.js';
import { structureJd } from '../../agents/roleAssist/index.js';
import { uploadedText } from './jd.upload.js';

/** Insert a JD version, copy its criteria, and put it in the approvals inbox. */
export async function createVersion(user, { role, version, body, criteria, note = '' }) {
  const sb = supabase();
  const v = unwrap(await sb.from('jd_versions').insert({
    role_id: role.id, version, body, change_note: note, status: 'pending',
  }).select().single());
  if (criteria?.length) {
    unwrap(await sb.from('criteria').insert(criteria.map((c) => ({
      jd_version_id: v.id, name: c.name, weight: c.weight, evidence_signals: c.evidence_signals,
      is_knockout: c.is_knockout, position: c.position,
    }))));
  }
  unwrap(await sb.from('approvals').insert({
    type: 'jd', role_id: role.id, jd_version_id: v.id,
    summary: `Job description for ${role.title} (version ${version}) is ready for review.`,
  }));
  return v;
}

export async function listVersions(roleId) {
  return unwrap(await supabase().from('jd_versions').select('*, criteria(*)').eq('role_id', roleId).order('version', { ascending: false }));
}

/** "No, rewrite it": retire the pending version and open the next one for approval. */
export async function revise(user, roleId, note) {
  const sb = supabase();
  const role = unwrap(await sb.from('roles').select('*').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  const versions = await listVersions(roleId);
  const latest = versions[0];
  const pending = versions.find((v) => v.status === 'pending');
  const base = pending || versions.find((v) => v.status === 'approved') || latest;

  if (pending) {
    unwrap(await sb.from('jd_versions').update({ status: 'superseded' }).eq('id', pending.id));
    unwrap(await sb.from('approvals').update({ status: 'rejected', decided_at: new Date().toISOString(), note })
      .eq('jd_version_id', pending.id).eq('status', 'pending'));
  }
  // The JD Writer rewrites the draft using the change request; it falls back to a plain copy if it cannot run.
  const baseCriteria = (base.criteria || []).sort((a, b) => a.position - b.position);
  const draft = await writeJd({ role, previous: { body: base.body, criteria: baseCriteria }, note });
  const wrote = draft.meta.writer !== 'template';
  const next = await createVersion(user, {
    role, version: latest.version + 1, note,
    body: wrote ? draft.body : { ...base.body, meta: { ...draft.meta, writer: 'template' } },
    criteria: wrote ? draft.criteria : baseCriteria,
  });
  await logEvent(user, draftEvent(role, next, draft.meta));
  await logEvent(user, { action: `Asked for changes to the job description for ${role.title}`, reason: note || 'Changes requested', entityType: 'jd_version', entityId: next.id, roleId });
  return next;
}

/** Edit the wording of a version that has not been approved yet. */
export async function updateBody(user, versionId, body) {
  const sb = supabase();
  const v = unwrap(await sb.from('jd_versions').select('*').eq('id', versionId).maybeSingle());
  if (!v) throw notFound('Job description version');
  if (v.status !== 'pending') throw new AppError(409, 'not_editable', 'An approved version cannot be edited. Ask for changes to create a new version.');
  // Keep the JD Writer's notes (sources, questions, quality flags) when a person edits the wording.
  const updated = unwrap(await sb.from('jd_versions').update({ body: { ...body, meta: v.body?.meta } }).eq('id', versionId).select().single());
  await logEvent(user, { action: 'Edited the job description draft', reason: `Version ${v.version}`, entityType: 'jd_version', entityId: versionId, roleId: v.role_id });
  return updated;
}

/**
 * "I already have a job description": read the uploaded file, put it into sections and open it for approval like any
 * other draft. If a draft is waiting it is replaced; an approved version stays live until this one is approved.
 */
export async function createFromUpload(user, roleId, file) {
  const sb = supabase();
  const role = unwrap(await sb.from('roles').select('*').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  const text = await uploadedText(file);
  const body = await structureJd({ role, text, filename: file.originalname });

  const versions = await listVersions(roleId);
  const pending = versions.find((v) => v.status === 'pending');
  if (pending) {
    unwrap(await sb.from('jd_versions').update({ status: 'superseded' }).eq('id', pending.id));
    unwrap(await sb.from('approvals').update({ status: 'rejected', decided_at: new Date().toISOString(), note: 'Replaced by an uploaded job description' })
      .eq('jd_version_id', pending.id).eq('status', 'pending'));
  }
  const next = await createVersion(user, { role, version: (versions[0]?.version || 0) + 1, body, criteria: [], note: `Uploaded: ${file.originalname}` });
  unwrap(await sb.from('roles').update({ jd_source: 'uploaded' }).eq('id', roleId));
  await logEvent(user, { action: `Uploaded a job description for ${role.title} (${file.originalname})`, reason: 'Waiting for approval', entityType: 'jd_version', entityId: next.id, roleId });
  return next;
}
