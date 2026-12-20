import { supabase } from '../lib/supabase.js';
import { AppError, unwrap } from '../lib/errors.js';
import { canApprove, isAllowedForInterviewer, isRestricted } from '../domain/access.js';

export const PROFILE_SELECT = 'id, full_name, email, app_role, active, interview_levels, approval_access, meet_link, designation:designations(id, name)';

/** The shape of a person that the app and the browser see. */
export function toUser(p) {
  return {
    id: p.id,
    label: p.full_name, // services and the audit log read `user.label`
    fullName: p.full_name,
    email: p.email,
    role: p.app_role,
    isAdmin: p.app_role === 'admin',
    designation: p.designation ? { id: p.designation.id, name: p.designation.name } : null,
    interviewLevels: p.interview_levels ?? [],
    approvalAccess: !!p.approval_access,
    meetLink: p.meet_link ?? null,
    // What the browser uses to pick screens; the server enforces the same rules on every request.
    restricted: p.app_role === 'interviewer' && !p.approval_access,
    canApprove: p.app_role !== 'interviewer' || !!p.approval_access,
  };
}

/** Load a person's profile and make sure they are allowed in at all. */
export async function loadActiveProfile(userId) {
  const profile = unwrap(await supabase().from('profiles').select(PROFILE_SELECT).eq('id', userId).maybeSingle());
  if (!profile || !profile.active) throw new AppError(403, 'no_access', 'This account does not have access. Ask an admin.');
  return profile;
}

const bearer = (req) => {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
};

// Checking a token costs two round trips to Supabase (about 0.8 s), so a verified person is remembered briefly.
// Changes an admin makes (switching someone off, new levels) clear that person at once; otherwise at most 30 s late.
const CACHE_MS = 30_000;
const verified = new Map(); // token -> { user, until }
export const clearAuthCache = (userId) => {
  for (const [token, v] of verified) if (!userId || v.user.id === userId) verified.delete(token);
};

/** Real sign-in check: the Supabase access token must be valid and belong to an active profile. */
export async function authenticate(req, _res, next) {
  const token = bearer(req);
  if (!token) throw new AppError(401, 'unauthenticated', 'Please sign in.');
  const hit = verified.get(token);
  if (hit && hit.until > Date.now()) { req.user = hit.user; return next(); }
  verified.delete(token);
  const { data, error } = await supabase().auth.getUser(token);
  if (error || !data?.user) throw new AppError(401, 'invalid_session', 'Your session has expired. Please sign in again.');
  const user = toUser(await loadActiveProfile(data.user.id));
  if (verified.size > 500) verified.clear();
  verified.set(token, { user, until: Date.now() + CACHE_MS });
  req.user = user;
  next();
}

/** Only people who may approve pass (admins, employees, interviewers with approval access). */
export function requireApprover(req, _res, next) {
  if (!req.user) throw new AppError(401, 'unauthenticated', 'Please sign in.');
  if (!canApprove(req.user)) throw new AppError(403, 'approval_only', 'You do not have approval access.');
  next();
}

/**
 * A restricted interviewer can only reach the few routes in domain/access.js, and only for roles, candidates and
 * interviews assigned to them. Everyone else passes straight through.
 */
export async function scopeInterviewer(req, _res, next) {
  if (!isRestricted(req.user)) return next();
  if (!isAllowedForInterviewer(req.method, req.path)) throw new AppError(403, 'not_for_interviewers', 'This is not available to interviewers.');
  const [, kind, id] = req.path.match(/^\/(roles|applications|interviews)\/([^/]+)/) || [];
  if (id) {
    const q = supabase().from('interviews').select('id', { head: false }).eq('interviewer_id', req.user.id).limit(1);
    const rows = unwrap(await (kind === 'interviews' ? q.eq('id', id) : kind === 'applications' ? q.eq('application_id', id) : q.in('application_id', (await roleApplicationIds(id)))));
    if (!rows.length) throw new AppError(403, 'not_assigned', 'This is not one of your interviews.');
  }
  next();
}

async function roleApplicationIds(roleId) {
  const rows = unwrap(await supabase().from('applications').select('id').eq('role_id', roleId));
  return rows.map((r) => r.id).concat('00000000-0000-0000-0000-000000000000');
}

/** Only admins pass. Always mount after `authenticate`. */
export function requireAdmin(req, _res, next) {
  if (!req.user) throw new AppError(401, 'unauthenticated', 'Please sign in.');
  if (!req.user.isAdmin) throw new AppError(403, 'admin_only', 'Only an admin can do this.');
  next();
}
