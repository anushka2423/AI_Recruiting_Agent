import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import multer from 'multer';
import { AppError } from '../../lib/errors.js';
import { listInterviews, scheduleInterview, submitScorecard, transcriptUrl } from './interviews.service.js';

const WRITEUP = /\.(txt|pdf|doc|docx)$/i;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (WRITEUP.test(file.originalname) ? cb(null, true) : cb(new AppError(400, 'bad_file_type', 'The call write-up must be a TXT, PDF or Word file.'))),
});

const uuid = z.string().uuid();

/** Mounted at /api/applications: POST /:id/interviews */
export const applicationInterviewsRouter = Router();
applicationInterviewsRouter.post('/:id/interviews', validate({
  params: z.object({ id: uuid }),
  body: z.object({
    round: z.union([z.literal(1), z.literal(2)]),
    interviewer: z.string().trim().min(1).max(80),
    scheduledAt: z.string().datetime({ offset: true }),
    videoLink: z.string().url().optional(),
  }),
}), async (req, res) => res.status(201).json({ interview: await scheduleInterview(req.user, req.params.id, req.body) }));

/** Mounted at /api/interviews */
export const interviewsRouter = Router();
interviewsRouter.get('/', validate({ query: z.object({ from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional() }) }),
  async (req, res) => res.json({ interviews: await listInterviews(req.validatedQuery) }));
const scorecardBody = z.object({
  ratings: z.record(z.string().max(120), z.number().int().min(1).max(5)).refine((r) => Object.keys(r).length >= 1, 'Rate at least one requirement'),
  notes: z.string().max(4000).default(''),
  recommendation: z.enum(['advance', 'reject']),
});

/** Multipart: field `transcript` (the call write-up file, required) plus `ratings` (JSON), `notes`, `recommendation`. */
interviewsRouter.post('/:id/scorecard', validate({ params: z.object({ id: uuid }) }), upload.single('transcript'), async (req, res) => {
  let ratings;
  try { ratings = JSON.parse(req.body.ratings || '{}'); } catch { throw new AppError(400, 'validation_error', 'The ratings could not be read.'); }
  const parsed = scorecardBody.safeParse({ ratings, notes: req.body.notes ?? '', recommendation: req.body.recommendation });
  if (!parsed.success) throw new AppError(400, 'validation_error', 'Some details are missing or wrong.', parsed.error.flatten().fieldErrors);
  res.json({ interview: await submitScorecard(req.user, req.params.id, parsed.data, req.file) });
});
interviewsRouter.get('/:id/transcript-url', validate({ params: z.object({ id: uuid }) }), async (req, res) => res.json(await transcriptUrl(req.params.id)));
