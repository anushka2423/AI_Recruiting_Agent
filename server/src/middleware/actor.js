/**
 * Phase 1 has no sign-in. Every request is made by "the hiring team", and the audit log says so.
 * This is the one seam to replace when authentication arrives: set req.user from a verified session
 * (id, display name, role) instead of this constant. Services only read `user.label`.
 */
export const HIRING_TEAM = Object.freeze({ label: 'Hiring team' });

export function attachActor(req, _res, next) {
  req.user = HIRING_TEAM;
  next();
}
