import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { listProfiles, loadMore, screenProfiles } from './sourcing.service.js';

/** Mounted at /api/roles: GET /:id/sourcing, POST /:id/sourcing/load, POST /:id/sourcing/screen */
export const sourcingRouter = Router();
const idParam = z.object({ id: z.string().uuid() });

sourcingRouter.get('/:id/sourcing', validate({ params: idParam }), async (req, res) => res.json(await listProfiles(req.params.id)));
sourcingRouter.post('/:id/sourcing/load', validate({ params: idParam }), async (req, res) => res.json(await loadMore(req.user, req.params.id)));

/** Check the saved profiles against the role's must-haves (again, after the must-haves changed). */
sourcingRouter.post('/:id/sourcing/screen', validate({ params: idParam }), async (req, res) => {
  const screening = await screenProfiles(req.params.id);
  res.json({ screening, ...(await listProfiles(req.params.id)) });
});
