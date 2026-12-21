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

/**
 * Who can be picked as an interviewer. With `round`, only people set up for that round. Without it, everyone who is
 * set up for any round (used when HR picks interviewers for a new role; one person may take both).
 */
teamRouter.get('/interviewers', validate({ query: z.object({ round: z.coerce.number().int().min(1).max(2).optional() }) }), async (req, res) => {
  const { round } = req.validatedQuery;
  let q = supabase().from('profiles').select('id, full_name, interview_levels, designation:designations(name)').eq('active', true);
  q = round ? q.contains('interview_levels', [round]) : q.not('interview_levels', 'eq', '{}');
  const rows = unwrap(await q.order('full_name'));
  res.json({ interviewers: rows.map((p) => ({ id: p.id, name: p.full_name, designation: p.designation?.name ?? null, levels: p.interview_levels })) });
});

/** Designation names, so the "job role" field can suggest them. Anyone signed in can read the names. */
teamRouter.get('/designations', async (_req, res) => {
  const rows = unwrap(await supabase().from('designations').select('id, name').order('name'));
  res.json({ designations: rows });
});
