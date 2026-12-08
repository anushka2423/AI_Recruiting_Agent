import { ZodError } from 'zod';
import multer from 'multer';
import { AppError } from '../lib/errors.js';

export const notFoundHandler = (_req, res) =>
  res.status(404).json({ error: { code: 'not_found', message: 'That address does not exist.' } });

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: { code: 'validation_error', message: 'Some details are missing or wrong.', details: err.flatten().fieldErrors },
    });
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Each file must be 10 MB or smaller.' : 'The upload could not be read.';
    return res.status(400).json({ error: { code: 'upload_error', message } });
  }
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong on our side.' } });
}
