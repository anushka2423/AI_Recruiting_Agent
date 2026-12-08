import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { apifyConfigured, claudeConfigured } from '../../config/env.js';
import { isPaused, setPaused } from './settings.service.js';

export const settingsRouter = Router();

settingsRouter.get('/', async (_req, res) => res.json({
  paused: await isPaused(),
  discoveryReady: apifyConfigured && claudeConfigured, // the keys it needs are set
}));
settingsRouter.put('/pause', validate({ body: z.object({ paused: z.boolean() }) }), async (req, res) => {
  res.json({ paused: await setPaused(req.user, req.body.paused) });
});
