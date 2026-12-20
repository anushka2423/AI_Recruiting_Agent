import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import multer from 'multer';
import { AppError } from '../../lib/errors.js';
import { aiDecide, listInterviews, requestInterview, respondToRequest, submitScorecard, transcriptUrl } from './interviews.service.js';

const WRITEUP = /\.(txt|pdf|doc|docx)$/i;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (WRITEUP.test(file.originalname) ? cb(null, true) : cb(new AppError(400, 'bad_file_type', 'The call write-up must be a TXT, PDF or Word file.'))),
});

const uuid = z.string().uuid();
const idParam = z.object({ id: uuid });

/** Mounted at /api/applications: POST /:id/interviews. The team asks; times are proposed automatically. */
export const applicationInterviewsRouter = Router();
applicationInterviewsRouter.post('/:id/interviews', validate({
  params: idParam,
  body: z.object({ round: z.union([z.literal(1), z.literal(2)]), interviewerId: uuid }),
}), async (req, res) => res.status(201).json({ interview: await requestInterview(req.user, req.params.id, req.body) }));

/** Mounted at /api/interviews */
export const interviewsRouter = Router();
const dt = z.string().datetime({ offset: true }).optional();
interviewsRouter.get('/', validate({ query: z.object({ from: dt, to: dt, pending: z.enum(['1']).optional() }) }),
  async (req, res) => res.json({ interviews: await listInterviews({ ...req.validatedQuery, pending: !!req.validatedQuery.pending }, req.user) }));

/** The interviewer approves some or all of the proposed times, or declines the request. */
interviewsRouter.post('/:id/respond', validate({
  params: idParam,
  body: z.object({ approve: z.boolean(), slots: z.array(z.string().datetime({ offset: true })).max(10).optional() }),
}), async (req, res) => res.json(await respondToRequest(req.user, req.params.id, req.body)));

const scorecardBody = z.object({
  ratings: z.record(z.string().max(120), z.number().int().min(1).max(5)).refine((r) => Object.keys(r).length >= 1, 'Rate at least one requirement'),
  notes: z.string().max(4000).default(''),
  recommendation: z.enum(['advance', 'reject']),
});

/** Multipart: field `transcript` (the call write-up; optional if the AI already read one), plus `ratings` (JSON), `notes`, `recommendation`. */
interviewsRouter.post('/:id/scorecard', validate({ params: idParam }), upload.single('transcript'), async (req, res) => {
  let ratings;
  try { ratings = JSON.parse(req.body.ratings || '{}'); } catch { throw new AppError(400, 'validation_error', 'The ratings could not be read.'); }
  const parsed = scorecardBody.safeParse({ ratings, notes: req.body.notes ?? '', recommendation: req.body.recommendation });
  if (!parsed.success) throw new AppError(400, 'validation_error', 'Some details are missing or wrong.', parsed.error.flatten().fieldErrors);
  res.json(await submitScorecard(req.user, req.params.id, parsed.data, req.file));
});

/** Multipart: field `transcript` (optional when one is already saved). The AI reads it against the job description. */
interviewsRouter.post('/:id/ai-decision', validate({ params: idParam }), upload.single('transcript'),
  async (req, res) => res.json(await aiDecide(req.user, req.params.id, req.file)));

interviewsRouter.get('/:id/transcript-url', validate({ params: idParam }), async (req, res) => res.json(await transcriptUrl(req.user, req.params.id)));
