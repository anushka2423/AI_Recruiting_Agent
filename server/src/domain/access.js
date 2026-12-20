/**
 * Who can do what. Three kinds of signed-in people:
 *   admin / employee           the hiring team: see everything
 *   interviewer with approval  sees every role and interview, and can approve
 *   interviewer (restricted)   sees only the roles and interviews assigned to them, and can only give feedback
 */
export const isRestricted = (u) => u?.role === 'interviewer' && !u.approvalAccess;
export const canApprove = (u) => !!u && (u.isAdmin || u.role === 'employee' || (u.role === 'interviewer' && !!u.approvalAccess));

const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const rx = (s) => new RegExp(`^${s}/?$`, 'i');
// The only routes a restricted interviewer may call (path is relative to /api).
const ALLOWED = [
  ['GET', rx('/auth/me')], ['POST', rx('/auth/logout')], ['POST', rx('/auth/change-password')],
  ['GET', rx('/settings')],
  ['GET', rx('/roles')], ['GET', rx(`/roles/${ID}`)],
  ['GET', rx(`/applications/${ID}`)], ['GET', rx(`/applications/${ID}/resume-url`)],
  ['GET', rx('/interviews')],
  ['POST', rx(`/interviews/${ID}/(scorecard|respond|ai-decision)`)], ['GET', rx(`/interviews/${ID}/transcript-url`)],
];

export const isAllowedForInterviewer = (method, path) => ALLOWED.some(([m, r]) => m === method && r.test(path));
