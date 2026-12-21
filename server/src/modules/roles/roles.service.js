import { randomUUID } from 'node:crypto';
import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { roundCount } from '../public/public.service.js';
import { logEvent } from '../audit/audit.service.js';
import { writeJd } from '../../agents/jdWriter/index.js';
import { draftEvent } from '../../agents/jdWriter/audit.js';
import { createVersion, listVersions } from '../jd/jd.service.js';
import { isRestricted } from '../../domain/access.js';
import { levelFromYears } from '../../domain/levels.js';
import { assertFairQuestions, normaliseQuestions } from '../../domain/questions.js';
import { suggestMustHaves, suggestQuestions } from '../../agents/roleAssist/index.js';

const countBy = (rows, key) => rows.reduce((m, r) => ((m[r[key]] = (m[r[key]] || 0) + 1), m), {});

const assignedRoleIds = async (userId) => {
  const rows = unwrap(await supabase().from('interviews').select('application:applications(role_id)').eq('interviewer_id', userId));
  return [...new Set(rows.map((r) => r.application?.role_id).filter(Boolean))];
};

/** Roles with the small summary the list and home pages need. */
export async function listRoles(user) {
  const sb = supabase();
  const only = isRestricted(user) ? await assignedRoleIds(user.id) : null;
  const [roles, apps, approvals, jds] = await Promise.all([
    sb.from('roles').select('*').order('created_at', { ascending: false }),
    sb.from('applications').select('role_id, state'),
    sb.from('approvals').select('role_id').eq('status', 'pending'),
    sb.from('jd_versions').select('role_id, version, status'),
  ]).then((rs) => rs.map(unwrap));

  return roles.filter((r) => !only || only.includes(r.id)).map((r) => {
    const mine = apps.filter((a) => a.role_id === r.id);
    const versions = jds.filter((j) => j.role_id === r.id);
    return {
      ...r,
      applicationCounts: countBy(mine, 'state'),
      applicationTotal: mine.length,
      pendingApprovals: approvals.filter((a) => a.role_id === r.id).length,
      jdApproved: versions.some((v) => v.status === 'approved'),
      jdVersion: Math.max(0, ...versions.filter((v) => v.status === 'approved').map((v) => v.version)),
    };
  });
}

export async function getRole(id) {
  const sb = supabase();
  const role = unwrap(await sb.from('roles').select('*').eq('id', id).maybeSingle());
  if (!role) throw notFound('Role');
  const roundApps = await roundCount(id, role.intake_from);
  const [versions, apps, approvals] = await Promise.all([
    listVersions(id),
    sb.from('applications').select('state').eq('role_id', id).then(unwrap),
    sb.from('approvals').select('*').eq('role_id', id).eq('status', 'pending').then(unwrap),
  ]);
  return {
    ...role,
    versions,
    applicationCounts: countBy(apps, 'state'),
    applicationTotal: apps.length,
    applicationsInRound: roundApps,
    pendingApprovals: approvals,
  };
}

/**
 * Step 1 of "New role": save the brief right away. The job description is written (or uploaded) next.
 * `team` holds the company branch and `level` is worked out from the experience range, so the job description
 * writer and the profile finder keep working as before.
 */
export async function createRole(user, input) {
  const sb = supabase();
  // HR picks who takes each interview. One person can take both.
  const people = unwrap(await sb.from('profiles').select('id, active').in('id', [...new Set([input.interviewer1Id, input.interviewer2Id])]));
  for (const id of [input.interviewer1Id, input.interviewer2Id]) {
    if (!people.some((p) => p.id === id && p.active)) throw new AppError(400, 'bad_interviewer', 'Pick the interviewers from the list.');
  }
  // A job role that is not yet a designation is added to the list, so it can be reused next time.
  const known = unwrap(await sb.from('designations').select('id, name'));
  if (!known.some((d) => d.name.trim().toLowerCase() === input.title.trim().toLowerCase())) {
    const made = await sb.from('designations').insert({ name: input.title.trim() }).select('id').single();
    if (!made.error) await logEvent(user, { action: `Created the designation ${input.title.trim()}`, reason: 'Added while creating a role', entityType: 'designation', entityId: made.data.id });
  }
  const role = unwrap(await sb.from('roles').insert({
    title: input.title, team: input.branch, level: levelFromYears(input.experienceMin),
    experience_min: input.experienceMin, experience_max: input.experienceMax, location: input.location, must_haves: input.mustHaves,
    interviewer1_id: input.interviewer1Id, interviewer2_id: input.interviewer2Id,
  }).select().single());
  await logEvent(user, { action: `Created the role ${role.title}`, reason: 'New role', entityType: 'role', entityId: role.id, roleId: role.id });
  return { role };
}

export const mustHaveSuggestions = (input) => suggestMustHaves(input);

// ---------- questions applicants answer on the public apply page ----------

export async function saveQuestions(user, roleId, questions) {
  assertFairQuestions(questions);
  const rows = normaliseQuestions(questions, randomUUID);
  const role = unwrap(await supabase().from('roles').update({ screening_questions: rows }).eq('id', roleId).select('id, title').maybeSingle());
  if (!role) throw notFound('Role');
  await logEvent(user, { action: `Set ${rows.length} applicant question${rows.length === 1 ? '' : 's'} for ${role.title}`, reason: 'Set by a person', entityType: 'role', entityId: roleId, roleId });
  return rows;
}

/** Suggestions only: nothing is saved until a person keeps them. */
export async function questionSuggestions(roleId) {
  const role = unwrap(await supabase().from('roles').select('*').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  const [version] = (await listVersions(roleId)).filter((v) => v.status !== 'superseded');
  const mustHaves = version?.body?.mustHaves?.length ? version.body.mustHaves : role.must_haves.split(',').map((m) => m.trim()).filter(Boolean);
  return suggestQuestions({ role, mustHaves, intro: version?.body?.intro || [] });
}

// Roles whose first draft is being written right now (stops two screens writing the same draft twice).
const writing = new Set();

/**
 * Write the first job description draft for a new role, reporting progress through `emit`.
 * Returns { version, questions } when finished, { busy: true } if another request is already writing it.
 * The draft is saved even if the screen that asked for it has gone away.
 */
export async function streamFirstDraft(user, roleId, emit) {
  if (writing.has(roleId)) return { busy: true };
  writing.add(roleId);
  try {
    const role = unwrap(await supabase().from('roles').select('*').eq('id', roleId).maybeSingle());
    if (!role) throw notFound('Role');
    const existing = await listVersions(roleId);
    if (existing.length) return { version: existing[0], questions: existing[0].body?.meta?.questions || [] };
    const draft = await writeJd({ role }, { onProgress: emit });
    const version = await createVersion(user, { role, version: 1, body: draft.body, criteria: draft.criteria });
    await logEvent(user, draftEvent(role, version, draft.meta));
    return { version, questions: draft.meta.questions };
  } finally {
    writing.delete(roleId);
  }
}

/**
 * Admin only (checked in the route): stop or start taking applications.
 * Starting after the cap was reached begins a new round, so the role does not close again on the next application.
 */
export async function setApplicationsOpen(user, roleId, open) {
  const role = unwrap(await supabase().from('roles').select('id, title, application_cap, intake_from').eq('id', roleId).maybeSingle());
  if (!role) throw notFound('Role');
  const patch = open ? { applications_closed_at: null } : { applications_closed_at: new Date().toISOString() };
  if (open && (await roundCount(roleId, role.intake_from)) >= role.application_cap) patch.intake_from = new Date().toISOString();
  unwrap(await supabase().from('roles').update(patch).eq('id', roleId).select('id').single());
  await logEvent(user, { action: `${open ? 'Started' : 'Stopped'} taking applications for ${role.title}`, reason: 'Set by an admin', entityType: 'role', entityId: roleId, roleId });
  return { open };
}
