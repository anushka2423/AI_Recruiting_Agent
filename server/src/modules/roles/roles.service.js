import { supabase } from '../../lib/supabase.js';
import { notFound, unwrap } from '../../lib/errors.js';
import { logEvent } from '../audit/audit.service.js';
import { writeJd } from '../../agents/jdWriter/index.js';
import { draftEvent } from '../../agents/jdWriter/audit.js';
import { createVersion, listVersions } from '../jd/jd.service.js';

const countBy = (rows, key) => rows.reduce((m, r) => ((m[r[key]] = (m[r[key]] || 0) + 1), m), {});

/** Roles with the small summary the list and home pages need. */
export async function listRoles() {
  const sb = supabase();
  const [roles, apps, approvals, jds] = await Promise.all([
    sb.from('roles').select('*').order('created_at', { ascending: false }),
    sb.from('applications').select('role_id, state'),
    sb.from('approvals').select('role_id').eq('status', 'pending'),
    sb.from('jd_versions').select('role_id, version, status'),
  ]).then((rs) => rs.map(unwrap));

  return roles.map((r) => {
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
    pendingApprovals: approvals,
  };
}

/** Step 1 of "New role": save the brief right away. The job description is written next (see streamFirstDraft). */
export async function createRole(user, input) {
  const sb = supabase();
  const role = unwrap(await sb.from('roles').insert({
    title: input.title, team: input.team, level: input.level, location: input.location, must_haves: input.mustHaves,
  }).select().single());
  await logEvent(user, { action: `Created the role ${role.title}`, reason: 'New role', entityType: 'role', entityId: role.id, roleId: role.id });
  return { role };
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
