import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import multer from 'multer';
import { AppError } from '../../lib/errors.js';
import { updateBody, revise, createFromUpload } from './jd.service.js';

export const jdRouter = Router();

const list = (n, max = 600) => z.array(z.string().min(1).max(max)).max(n);

const bodySchema = z.object({
  headline: z.string().trim().min(1).max(200),
  tagline: z.string().trim().max(250).default(''),
  introTitle: z.string().trim().min(1).max(200),
  intro: list(10, 1500).min(1),
  responsibilities: list(20, 500),
  mustHaves: list(20, 500),
  goodToHave: list(20, 500).default([]),
  mindset: z.object({ intro: z.string().trim().max(400).default(''), points: list(12, 400), closing: list(5, 600).default([]) }),
});

jdRouter.put('/jd-versions/:id', validate({ params: z.object({ id: z.string().uuid() }), body: bodySchema }), async (req, res) => {
  res.json({ version: await updateBody(req.user, req.params.id, req.body) });
});

jdRouter.post('/roles/:id/jd/revise', validate({ params: z.object({ id: z.string().uuid() }), body: z.object({ note: z.string().trim().max(500).default('') }) }), async (req, res) => {
  res.status(201).json({ version: await revise(req.user, req.params.id, req.body.note) });
});

const jdUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (/\.(pdf|docx|txt)$/i.test(file.originalname) ? cb(null, true) : cb(new AppError(400, 'bad_file_type', 'Upload the job description as a PDF, Word (.docx) or text file.'))),
});

/** Multipart: field `file`. Turns an existing job description into a draft that waits for approval. */
jdRouter.post('/roles/:id/jd/upload', validate({ params: z.object({ id: z.string().uuid() }) }), jdUpload.single('file'), async (req, res) => {
  if (!req.file) throw new AppError(400, 'no_file', 'Choose a file to upload.');
  res.status(201).json({ version: await createFromUpload(req.user, req.params.id, req.file) });
});
