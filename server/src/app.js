import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { attachActor } from './middleware/actor.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { healthRouter } from './modules/health/health.routes.js';
import { aiRouter } from './modules/ai/ai.routes.js';
import { rolesRouter } from './modules/roles/roles.routes.js';
import { jdRouter } from './modules/jd/jd.routes.js';
import { discoveryRouter } from './modules/discovery/discovery.routes.js';
import { roleApplicationsRouter, applicationsRouter } from './modules/applications/applications.routes.js';
import { applicationInterviewsRouter, interviewsRouter } from './modules/interviews/interviews.routes.js';
import { approvalsRouter } from './modules/approvals/approvals.routes.js';
import { auditRouter } from './modules/audit/audit.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN.split(','), credentials: false }));
  app.use(express.json({ limit: '1mb' }));

  const api = express.Router();
  api.use('/health', healthRouter);

  api.use(attachActor); // no sign-in in Phase 1: see middleware/actor.js
  api.use('/ai', aiRouter);
  api.use('/dashboard', dashboardRouter);
  api.use('/settings', settingsRouter);
  api.use('/audit', auditRouter);
  api.use('/approvals', approvalsRouter);
  api.use('/roles', discoveryRouter);
  api.use('/roles', roleApplicationsRouter);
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
