import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import { AppError } from '../../lib/errors.js';
import { applyToJob, getPublicJob } from './public.service.js';
import { chooseSlot, getSlotOffer } from '../interviews/interviews.service.js';

/** Open to everyone, no sign-in. Mounted before the sign-in check. Keep this surface as small as possible. */
export const publicRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }, // 5 MB also fits serverless request limits
  fileFilter: (_req, file, cb) => (/\.(pdf|doc|docx)$/i.test(file.originalname) ? cb(null, true) : cb(new AppError(400, 'bad_file_type', 'Please upload your resume as a PDF or Word file.'))),
});

const idParam = z.object({ id: z.string().uuid() });

const applyBody = z.object({
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(120),
  email: z.string().trim().toLowerCase().email('Please enter a valid email.').max(200),
  phone: z.string().trim().regex(/^\d{7,15}$/, 'Enter your phone number using digits only (7 to 15 numbers).'),
  coverNote: z.string().trim().max(2000).optional().default(''),
  consent: z.literal('true', { errorMap: () => ({ message: 'Please agree so we can review your application.' }) }),
  // The applicant's replies to the role's questions: JSON of { questionId: text }.
  answers: z.string().max(20000).optional().default('{}').transform((v, ctx) => {
    try { const o = JSON.parse(v); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { ctx.addIssue({ code: 'custom', message: 'Your answers could not be read.' }); return z.NEVER; }
  }),
  source: z.enum(['linkedin']).optional().catch(undefined), // from the apply link shared on LinkedIn
  website: z.string().max(0).optional().default(''), // hidden field: only bots fill it in
});

publicRouter.get('/jobs/:id', validate({ params: idParam }), async (req, res) => res.json({ job: await getPublicJob(req.params.id) }));

/** Multipart: field `resume` (PDF or Word, required) plus fullName, email, phone, coverNote, consent. */
publicRouter.post('/jobs/:id/apply',
  rateLimit({ windowMs: 60 * 60_000, max: 10, message: 'You have sent several applications in a short time. Please try again later.' }),
  validate({ params: idParam }),
  upload.single('resume'),
  async (req, res) => {
    const parsed = applyBody.safeParse(req.body);
    if (!parsed.success) {
      // A filled-in hidden field means a bot: act as if it worked, store nothing.
      if (parsed.error.issues.some((i) => i.path[0] === 'website')) return res.status(201).json({ applied: true });
      throw new AppError(400, 'validation_error', 'Some details are missing or wrong.', parsed.error.flatten().fieldErrors);
    }
    if (!req.file) throw new AppError(400, 'no_file', 'Please attach your resume.');
    res.status(201).json(await applyToJob(req.params.id, parsed.data, req.file));
  });

/** The candidate's private interview link. The long random token in the address is the only key. */
const tokenParam = z.object({ token: z.string().min(20).max(80).regex(/^[A-Za-z0-9_-]+$/) });
const limit = rateLimit({ windowMs: 10 * 60_000, max: 60, message: 'Too many requests. Please wait a few minutes.' });
publicRouter.get('/schedule/:token', limit, validate({ params: tokenParam }), async (req, res) => res.json(await getSlotOffer(req.params.token)));
publicRouter.post('/schedule/:token', limit, validate({ params: tokenParam, body: z.object({ slot: z.string().datetime({ offset: true }) }) }),
  async (req, res) => res.json(await chooseSlot(req.params.token, req.body.slot)));
