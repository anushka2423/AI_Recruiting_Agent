import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { TEAMS } from '../../domain/teams.js';
import { questionsSchema } from '../../domain/questions.js';
import { runShortlisting } from '../shortlist/shortlist.service.js';
import { isRestricted } from '../../domain/access.js';
import { createRole, getRole, listRoles, mustHaveSuggestions, questionSuggestions, setApplicationsOpen, saveQuestions, streamFirstDraft } from './roles.service.js';

export const rolesRouter = Router();
const idParam = z.object({ id: z.string().uuid() });

const years = z.coerce.number().int().min(0).max(40);
const createSchema = z.object({
  title: z.string().trim().min(2).max(120),
  branch: z.enum(TEAMS, { message: 'Choose one of the company branches in the list.' }),
  experienceMin: years,
  experienceMax: years,
  location: z.string().trim().min(1).max(120),
  mustHaves: z.string().trim().min(2).max(1000),
  interviewer1Id: z.string().uuid({ message: 'Choose who takes the first interview.' }),
  interviewer2Id: z.string().uuid({ message: 'Choose who takes the second interview.' }),
}).refine((b) => b.experienceMax >= b.experienceMin, { message: 'The most years cannot be less than the fewest.', path: ['experienceMax'] });

const suggestSchema = z.object({
  title: z.string().trim().min(2).max(120),
  branch: z.enum(TEAMS).optional(),
  experienceMin: years.default(0),
  experienceMax: years.default(0),
});

rolesRouter.get('/', async (req, res) => res.json({ roles: await listRoles(req.user) }));
rolesRouter.post('/', validate({ body: createSchema }), async (req, res) => res.status(201).json(await createRole(req.user, req.body)));
rolesRouter.post('/suggest-must-haves', validate({ body: suggestSchema }), async (req, res) => res.json(await mustHaveSuggestions(req.body)));
rolesRouter.get('/:id', validate({ params: idParam }), async (req, res) => {
  const role = await getRole(req.params.id);
  // An interviewer sees the role and its job description, not what is waiting for approval.
  res.json({ role: isRestricted(req.user) ? { ...role, pendingApprovals: [], applicationCounts: {}, applicationTotal: 0 } : role });
});

/** Admin only: stop or start taking applications. A role also stops by itself when it reaches its cap. */
rolesRouter.put('/:id/applications', requireAdmin, validate({ params: idParam, body: z.object({ open: z.boolean() }) }),
  async (req, res) => res.json(await setApplicationsOpen(req.user, req.params.id, req.body.open)));

/** Score new applicants against the must-haves and update who is shortlisted. Runs on its own after each application. */
rolesRouter.post('/:id/shortlist/run', validate({ params: idParam }), async (req, res) => res.json(await runShortlisting(req.params.id)));

rolesRouter.put('/:id/questions', validate({ params: idParam, body: z.object({ questions: questionsSchema }) }),
  async (req, res) => res.json({ questions: await saveQuestions(req.user, req.params.id, req.body.questions) }));
rolesRouter.post('/:id/questions/suggest', validate({ params: idParam }), async (req, res) => res.json(await questionSuggestions(req.params.id)));

/**
 * Writes the first job description draft and streams it as server-sent events:
 * { type: 'partial', partial } as it is written, { type: 'status', message }, then { type: 'done' }
 * (or { type: 'busy' } if it is already being written, or { type: 'error', message }).
 */
rolesRouter.post('/:id/jd/generate', validate({ params: idParam }), async (req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const send = (evt) => { if (!res.writableEnded && !res.destroyed) res.write(`data: ${JSON.stringify(evt)}\n\n`); };
  let last = 0;
  let pending = null;
  const flush = () => { if (pending) { send(pending); pending = null; last = Date.now(); } };
  const emit = (evt) => {
    if (evt.type !== 'partial') { flush(); send(evt); return; }
    pending = evt;
    if (Date.now() - last > 120) flush(); // at most about 8 updates a second
  };
  try {
    const r = await streamFirstDraft(req.user, req.params.id, emit);
    flush();
    send(r.busy ? { type: 'busy' } : { type: 'done', questions: r.questions });
  } catch (err) {
    send({ type: 'error', message: err.message || 'Something went wrong while writing the job description.' });
  } finally {
    res.end();
  }
});
