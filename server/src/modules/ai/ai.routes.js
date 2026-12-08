import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { writeJd } from '../../agents/jdWriter/index.js';
import { claudeStatus } from './ai.service.js';

export const aiRouter = Router();
aiRouter.get('/status', (_req, res) => res.json(claudeStatus()));

const briefSchema = z.object({
  title: z.string().trim().min(2).max(120),
  team: z.string().trim().min(1).max(80),
  level: z.enum(['Junior', 'Mid', 'Senior', 'Lead']),
  location: z.string().trim().min(1).max(120),
  mustHaves: z.string().trim().min(2).max(1000),
});

/** Try the JD Writer on a brief without saving anything (no database needed). */
aiRouter.post('/jd-writer/preview', validate({ body: briefSchema }), async (req, res) => {
  const { mustHaves, ...rest } = req.body;
  const { body, criteria, meta } = await writeJd({ role: { ...rest, must_haves: mustHaves } });
  res.json({ body, criteria, meta });
});
