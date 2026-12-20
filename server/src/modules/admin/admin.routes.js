import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import * as svc from './admin.service.js';

/** Everything here is admin only: the router is mounted behind `requireAdmin`. */
export const adminRouter = Router();

const uuid = z.string().uuid();
const idParam = z.object({ id: uuid });
const name = z.string().trim().min(2).max(80);
const password = z.string().min(10, 'Use at least 10 characters.').max(128);
// 1 = can take first interviews, 2 = can take second interviews.
const levels = z.array(z.union([z.literal(1), z.literal(2)])).max(2).transform((l) => [...new Set(l)].sort());

// ----- designations -----
adminRouter.get('/designations', async (_req, res) => res.json({ designations: await svc.listDesignations() }));
adminRouter.post('/designations', validate({ body: z.object({ name }) }),
  async (req, res) => res.status(201).json({ designation: await svc.createDesignation(req.user, req.body.name) }));
adminRouter.patch('/designations/:id', validate({ params: idParam, body: z.object({ name }) }),
  async (req, res) => res.json({ designation: await svc.renameDesignation(req.user, req.params.id, req.body.name) }));
adminRouter.delete('/designations/:id', validate({ params: idParam }), async (req, res) => {
  await svc.deleteDesignation(req.user, req.params.id);
  res.status(204).end();
});

// ----- employees -----
adminRouter.get('/employees', async (_req, res) => res.json({ employees: await svc.listEmployees() }));
adminRouter.post('/employees', validate({
  body: z.object({
    fullName: name, email: z.string().trim().toLowerCase().email(), password,
    designationId: uuid.nullable().optional(), interviewLevels: levels.default([]),
    appRole: z.enum(['employee', 'interviewer']).default('employee'), approvalAccess: z.boolean().default(false),
  }),
}), async (req, res) => res.status(201).json({ employee: await svc.createEmployee(req.user, req.body) }));
adminRouter.patch('/employees/:id', validate({
  params: idParam,
  body: z.object({ fullName: name.optional(), designationId: uuid.nullable().optional(), interviewLevels: levels.optional(), appRole: z.enum(['employee', 'interviewer']).optional(), approvalAccess: z.boolean().optional(), active: z.boolean().optional() })
    .refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
}), async (req, res) => res.json({ employee: await svc.updateEmployee(req.user, req.params.id, req.body) }));
adminRouter.post('/employees/:id/password', validate({ params: idParam, body: z.object({ password }) }), async (req, res) => {
  await svc.resetPassword(req.user, req.params.id, req.body.password);
  res.status(204).end();
});
