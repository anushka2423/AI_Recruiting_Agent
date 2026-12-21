import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { PROFILE_SELECT, clearAuthCache } from '../../middleware/auth.js';
import { logEvent } from '../audit/audit.service.js';

const employeeOf = (p) => ({
  id: p.id, fullName: p.full_name, email: p.email, role: p.app_role, active: p.active,
  interviewLevels: p.interview_levels ?? [], designation: p.designation ?? null, approvalAccess: !!p.approval_access, meetLink: p.meet_link ?? null,
});

// ---------- designations ----------

export async function listDesignations() {
  const [designations, profiles] = await Promise.all([
    supabase().from('designations').select('id, name, created_at').order('name').then(unwrap),
    supabase().from('profiles').select('designation_id').then(unwrap),
  ]);
  return designations.map((d) => ({ ...d, employeeCount: profiles.filter((p) => p.designation_id === d.id).length }));
}

export async function createDesignation(user, name) {
  const d = unwrap(await supabase().from('designations').insert({ name }).select('id, name, created_at').single());
  await logEvent(user, { action: `Created the designation ${d.name}`, reason: 'Set up by an admin', entityType: 'designation', entityId: d.id });
  return { ...d, employeeCount: 0 };
}

export async function renameDesignation(user, id, name) {
  const d = unwrap(await supabase().from('designations').update({ name }).eq('id', id).select('id, name, created_at').maybeSingle());
  if (!d) throw notFound('Designation');
  await logEvent(user, { action: `Renamed a designation to ${d.name}`, reason: 'Set up by an admin', entityType: 'designation', entityId: id });
  return d;
}

export async function deleteDesignation(user, id) {
  const sb = supabase();
  const d = unwrap(await sb.from('designations').select('id, name').eq('id', id).maybeSingle());
  if (!d) throw notFound('Designation');
  const used = unwrap(await sb.from('profiles').select('id').eq('designation_id', id).limit(1));
  if (used.length) throw new AppError(409, 'in_use', `${d.name} is assigned to someone. Give them another designation first.`);
  unwrap(await sb.from('designations').delete().eq('id', id));
  await logEvent(user, { action: `Removed the designation ${d.name}`, reason: 'Set up by an admin', entityType: 'designation', entityId: id });
}

async function assertDesignation(id) {
  if (!id) return;
  const found = unwrap(await supabase().from('designations').select('id').eq('id', id).maybeSingle());
  if (!found) throw new AppError(400, 'bad_designation', 'That designation does not exist.');
}

// ---------- employees ----------

export async function listEmployees() {
  const rows = unwrap(await supabase().from('profiles').select(PROFILE_SELECT).order('full_name'));
  return rows.map(employeeOf);
}

async function getProfile(id) {
  const p = unwrap(await supabase().from('profiles').select(PROFILE_SELECT).eq('id', id).maybeSingle());
  if (!p) throw notFound('Employee');
  return p;
}

/** Finds a sign-in (Supabase Auth) by email. Used to recover a sign-in that was left behind without a team profile. */
async function findAuthUser(email) {
  for (let page = 1; page <= 25; page += 1) {
    const { data, error } = await supabase().auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

/**
 * Creates the sign-in (Supabase Auth) and the profile together; if the second step fails the first is undone.
 * If the email already has a sign-in but no one on the team uses it (left over from an earlier attempt), that sign-in is reused
 * with the new password instead of refusing.
 */
export async function createEmployee(user, { fullName, email, password, designationId, interviewLevels, appRole = 'employee', approvalAccess = false }) {
  await assertDesignation(designationId);
  const sb = supabase();
  let authId;
  let reused = false;
  const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (error) {
    const taken = /already|registered|exists/i.test(error.message);
    if (!taken) throw new AppError(400, 'create_failed', error.message);
    const old = await findAuthUser(email);
    const hasProfile = old && unwrap(await sb.from('profiles').select('id').eq('id', old.id).maybeSingle());
    if (!old || hasProfile) throw new AppError(409, 'email_taken', 'Someone with that email already has an account.');
    const fix = await sb.auth.admin.updateUserById(old.id, { password, email_confirm: true, user_metadata: { full_name: fullName } });
    if (fix.error) throw new AppError(400, 'create_failed', fix.error.message);
    authId = old.id;
    reused = true;
  } else authId = data.user.id;
  const { error: profileError } = await sb.from('profiles').insert({
    id: authId, full_name: fullName, email, app_role: appRole,
    designation_id: designationId ?? null, interview_levels: interviewLevels ?? [], approval_access: appRole === 'interviewer' && approvalAccess,
  });
  if (profileError) {
    if (!reused) await sb.auth.admin.deleteUser(authId).catch(() => {});
    throw new AppError(500, 'create_failed', profileError.message);
  }
  await logEvent(user, { action: `Added ${fullName} to the team`, reason: 'Set up by an admin', entityType: 'profile', entityId: authId });
  return employeeOf(await getProfile(authId));
}

export async function updateEmployee(user, id, patch) {
  const current = await getProfile(id);
  if (id === user.id && patch.active === false) throw new AppError(409, 'self_lockout', 'You cannot switch off your own account.');
  await assertDesignation(patch.designationId);
  const update = {};
  if (patch.fullName !== undefined) update.full_name = patch.fullName;
  if (patch.designationId !== undefined) update.designation_id = patch.designationId;
  if (patch.interviewLevels !== undefined) update.interview_levels = patch.interviewLevels;
  if (patch.active !== undefined) update.active = patch.active;
  if ((patch.appRole !== undefined || patch.approvalAccess !== undefined) && current.app_role === 'admin') throw new AppError(409, 'admin_fixed', 'An admin\'s access cannot be changed here.');
  if (patch.meetLink !== undefined) update.meet_link = patch.meetLink;
  if (patch.appRole !== undefined) update.app_role = patch.appRole;
  const nextRole = patch.appRole ?? current.app_role;
  if (patch.approvalAccess !== undefined || patch.appRole !== undefined) update.approval_access = nextRole === 'interviewer' && (patch.approvalAccess ?? current.approval_access);
  unwrap(await supabase().from('profiles').update(update).eq('id', id));
  clearAuthCache(id); // switching someone off or changing their details takes effect straight away
  const parts = [];
  if (patch.designationId !== undefined) parts.push('designation');
  if (patch.interviewLevels !== undefined) parts.push('interview levels');
  if (patch.active !== undefined) parts.push(patch.active ? 'switched on' : 'switched off');
  if (patch.fullName !== undefined) parts.push('name');
  if (patch.appRole !== undefined || patch.approvalAccess !== undefined) parts.push('access');
  await logEvent(user, { action: `Updated ${current.full_name} (${parts.join(', ')})`, reason: 'Set up by an admin', entityType: 'profile', entityId: id });
  return employeeOf(await getProfile(id));
}

export async function resetPassword(user, id, password) {
  const p = await getProfile(id);
  const { error } = await supabase().auth.admin.updateUserById(id, { password });
  if (error) throw new AppError(400, 'password_rejected', error.message);
  clearAuthCache(id);
  await logEvent(user, { action: `Set a new password for ${p.full_name}`, reason: 'Set up by an admin', entityType: 'profile', entityId: id });
}
