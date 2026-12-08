import { Router } from 'express';
import { supabase } from '../../lib/supabase.js';
import { unwrap } from '../../lib/errors.js';

export const dashboardRouter = Router();

/** Real counts for the home page: where applicants are, how many roles are open, what is waiting. */
dashboardRouter.get('/', async (_req, res) => {
  const sb = supabase();
  const [apps, roles, approvals] = await Promise.all([
    sb.from('applications').select('state').then(unwrap),
    sb.from('roles').select('status').then(unwrap),
    sb.from('approvals').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  const funnel = apps.reduce((m, a) => ((m[a.state] = (m[a.state] || 0) + 1), m), {});
  res.json({
    funnel,
    totalApplicants: apps.length,
    openRoles: roles.filter((r) => r.status === 'open').length,
    rolesTotal: roles.length,
    pendingApprovals: approvals.count ?? 0,
  });
});
