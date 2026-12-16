import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { rateLimit } from '../../middleware/rateLimit.js';
import * as svc from './auth.service.js';

const password = z.string().min(10, 'Use at least 10 characters.').max(128);

/** Public: sign in and refresh a session. Mounted before the sign-in check. */
export const authPublicRouter = Router();
authPublicRouter.post('/login',
  rateLimit({ windowMs: 15 * 60_000, max: 20, message: 'Too many sign-in attempts. Please wait a few minutes.' }),
  validate({ body: z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(128) }) }),
  async (req, res) => res.json(await svc.login(req.body.email, req.body.password)));
authPublicRouter.post('/refresh', validate({ body: z.object({ refreshToken: z.string().min(10).max(2000) }) }),
  async (req, res) => res.json(await svc.refresh(req.body.refreshToken)));

/** Signed-in people only. Mounted after the sign-in check. */
export const authRouter = Router();
authRouter.get('/me', (req, res) => res.json({ user: req.user }));
authRouter.post('/logout', async (req, res) => {
  await svc.logout((req.headers.authorization || '').slice(7));
  res.status(204).end();
});
authRouter.post('/change-password',
  rateLimit({ windowMs: 15 * 60_000, max: 10 }),
  validate({ body: z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }).refine((b) => b.currentPassword !== b.newPassword, { message: 'Choose a new password that is different from the current one.', path: ['newPassword'] }) }),
  async (req, res) => {
    await svc.changePassword(req.user, req.body.currentPassword, req.body.newPassword);
    res.status(204).end();
  });
