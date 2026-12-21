import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../lib/errors.js';
import { STATES } from '../../domain/applicationStates.js';
import { isRestricted } from '../../domain/access.js';
import * as svc from './applications.service.js';

const ALLOWED = /\.(pdf|doc|docx)$/i;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 20 },
  fileFilter: (_req, file, cb) => (ALLOWED.test(file.originalname) ? cb(null, true) : cb(new AppError(400, 'bad_file_type', 'Only PDF or Word files can be added.'))),
});

const id = z.object({ id: z.string().uuid() });

/** Mounted at /api/roles: GET/POST /:id/applications */
export const roleApplicationsRouter = Router();
roleApplicationsRouter.get('/:id/applications', validate({ params: id }), async (req, res) => res.json({ applications: await svc.listForRole(req.params.id) }));
roleApplicationsRouter.post('/:id/applications', validate({ params: id }), upload.array('resumes', 20), async (req, res) => {
  if (!req.files?.length) throw new AppError(400, 'no_files', 'Choose at least one resume.');
  res.status(201).json(await svc.addResumes(req.user, req.params.id, req.files));
});

/** Mounted at /api/applications */
export const applicationsRouter = Router();
applicationsRouter.get('/', validate({ query: z.object({ state: z.enum(STATES).optional(), roleId: z.string().uuid().optional(), q: z.string().max(80).optional() }) }),
  async (req, res) => res.json({ applications: await svc.listAll(req.validatedQuery) }));
applicationsRouter.get('/:id', validate({ params: id }), async (req, res) => {
  const a = await svc.getApplication(req.params.id);
  if (!isRestricted(req.user)) return res.json({ application: a });
  // An interviewer sees the candidate and their own interviews only: no screening score, no other interviewers' notes.
  const { screening: _s, resume_text: _t, ...rest } = a;
  res.json({ application: { ...rest, interviews: (a.interviews || []).filter((i) => i.interviewer_id === req.user.id) } });
});
applicationsRouter.get('/:id/resume-url', validate({ params: id }), async (req, res) => res.json(await svc.resumeUrl(req.params.id)));
applicationsRouter.post('/:id/fill-contact', validate({ params: id }), async (req, res) => res.json(await svc.fillContactFromResume(req.params.id)));
applicationsRouter.post('/:id/move', validate({ params: id, body: z.object({ to: z.enum(STATES), reason: z.string().max(500).optional() }) }),
  async (req, res) => res.json({ application: await svc.moveApplication(req.user, req.params.id, req.body.to, req.body.reason) }));
applicationsRouter.post('/:id/decline', validate({ params: id, body: z.object({ reason: z.string().max(500).optional() }) }),
  async (req, res) => { const { mail, ...application } = await svc.declineApplication(req.user, req.params.id, req.body.reason); res.json({ application, mail }); });
applicationsRouter.delete('/:id', validate({ params: id }), async (req, res) => res.json(await svc.deleteApplication(req.user, req.params.id)));
applicationsRouter.post('/:id/reopen', validate({ params: id }), async (req, res) => res.json({ application: await svc.reopenApplication(req.user, req.params.id) }));
applicationsRouter.post('/:id/hold', validate({ params: id }), async (req, res) => res.json({ application: await svc.toggleHold(req.user, req.params.id) }));
applicationsRouter.patch('/:id/candidate', validate({
  params: id,
  body: z.object({ full_name: z.string().trim().min(1).max(120).optional(), email: z.string().email().nullable().optional(), phone: z.string().max(40).nullable().optional(), source_channel: z.string().max(60).optional(), referred_by: z.string().max(120).nullable().optional() }).refine((b) => Object.keys(b).length > 0, 'Nothing to update'),
}), async (req, res) => res.json({ application: await svc.updateCandidate(req.user, req.params.id, req.body) }));
