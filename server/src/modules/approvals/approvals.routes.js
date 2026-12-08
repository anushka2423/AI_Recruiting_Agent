import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { approve, approveAll, listApprovals, reject } from './approvals.service.js';

export const approvalsRouter = Router();
const idParam = z.object({ id: z.string().uuid() });

approvalsRouter.get('/', async (_req, res) => res.json({ approvals: await listApprovals() }));
approvalsRouter.post('/approve-all', async (req, res) => res.json({ approved: await approveAll(req.user) }));
approvalsRouter.post('/:id/approve', validate({ params: idParam }), async (req, res) => res.json(await approve(req.user, req.params.id)));
approvalsRouter.post('/:id/reject', validate({ params: idParam, body: z.object({ note: z.string().max(500).optional() }) }), async (req, res) => res.json(await reject(req.user, req.params.id, req.body.note)));
