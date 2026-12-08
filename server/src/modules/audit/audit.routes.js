import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { listEvents } from './audit.service.js';

export const auditRouter = Router();

auditRouter.get('/', validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(500).default(100), roleId: z.string().uuid().optional(), entityId: z.string().uuid().optional() }) }), async (req, res) => {
  res.json({ events: await listEvents(req.validatedQuery) });
});
