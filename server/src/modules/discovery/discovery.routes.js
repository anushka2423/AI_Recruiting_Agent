import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { dismissSuggestion, getDiscovery, planDiscovery, queryInput, runDiscovery } from './discovery.service.js';

export const discoveryRouter = Router();
const idParam = z.object({ id: z.string().uuid() });

discoveryRouter.get('/:id/discovery', validate({ params: idParam }), async (req, res) => res.json(await getDiscovery(req.params.id)));
discoveryRouter.post('/:id/discovery/plan', validate({ params: idParam }), async (req, res) => res.json(await planDiscovery(req.user, req.params.id)));
discoveryRouter.post('/:id/discovery/run', validate({ params: idParam, body: queryInput.optional() }), async (req, res) => res.json(await runDiscovery(req.user, req.params.id, req.body)));
discoveryRouter.post('/:id/discovery/suggestions/:sid/dismiss', validate({ params: z.object({ id: z.string().uuid(), sid: z.string().uuid() }) }), async (req, res) => {
  res.json(await dismissSuggestion(req.user, req.params.id, req.params.sid));
});
