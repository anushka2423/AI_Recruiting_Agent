import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { authenticate, requireAdmin, requireApprover, scopeInterviewer } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './modules/health/health.routes.js';
import { aiRouter } from './modules/ai/ai.routes.js';
import { rolesRouter } from './modules/roles/roles.routes.js';
import { jdRouter } from './modules/jd/jd.routes.js';
import { roleApplicationsRouter, applicationsRouter } from './modules/applications/applications.routes.js';
import { applicationInterviewsRouter, interviewsRouter } from './modules/interviews/interviews.routes.js';
import { approvalsRouter } from './modules/approvals/approvals.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { authPublicRouter, authRouter } from './modules/auth/auth.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { teamRouter } from './modules/team/team.routes.js';
import { sourcingRouter } from './modules/sourcing/sourcing.routes.js';
import { publicRouter } from './modules/public/public.routes.js';

/** `authenticate` can be swapped in tests; the real one checks a Supabase session and the person's profile. */
export function createApp({ authenticate: auth = authenticate } = {}) {
  const app = express();
  app.set('trust proxy', 1); // behind Vercel / a proxy, so rate limits see the visitor's address
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN.split(','), credentials: false }));
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  // Open to everyone: health, sign-in, and the public job and apply pages.
  api.use('/health', healthRouter);
  api.use('/auth', authPublicRouter);
  api.use('/public', publicRouter);

  // Everything below needs a signed-in person (admin or employee).
  api.use(auth);
  api.use(scopeInterviewer); // interviewers without approval access reach only their own interviews
  api.use('/auth', authRouter);
  api.use('/team', teamRouter);
  // Admin only: employees and designations.
  api.use('/admin', requireAdmin, adminRouter);

  api.use('/ai', aiRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/settings', settingsRouter);
  api.use('/audit', auditRouter);
  api.use('/approvals', requireApprover, approvalsRouter);
  api.use('/roles', roleApplicationsRouter);
  api.use('/roles', sourcingRouter);
  api.use('/roles', rolesRouter);
  api.use('/', jdRouter);
  api.use('/applications', applicationInterviewsRouter);
  api.use('/applications', applicationsRouter);
  api.use('/interviews', interviewsRouter);

  app.use('/api', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
