import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { supabase } from '../../lib/supabase.js';
import { unwrap } from '../../lib/errors.js';

/**
 * For every signed-in person: who can be picked as the interviewer for a round.
 * Only names and ids are returned. The full team list and designations are admin only.
 */
export const teamRouter = Router();

teamRouter.get('/interviewers', validate({ query: z.object({ round: z.coerce.number().int().min(1).max(2) }) }), async (req, res) => {
  const rows = unwrap(await supabase().from('profiles').select('id, full_name').eq('active', true)
    .contains('interview_levels', [req.validatedQuery.round]).order('full_name'));
  res.json({ interviewers: rows.map((p) => ({ id: p.id, name: p.full_name })) });
});
