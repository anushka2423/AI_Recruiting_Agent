import { AppError } from '../lib/errors.js';

/**
 * Small in-memory limiter per client address. It slows down password guessing and form spam.
 * On serverless hosting each instance keeps its own counts, so treat it as a speed bump, not a wall.
 */
export function rateLimit({ windowMs, max, message = 'Too many attempts. Please wait a while and try again.' }) {
  const hits = new Map();
  return (req, _res, next) => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
    } else if (++entry.count > max) {
      throw new AppError(429, 'rate_limited', message);
    }
    if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    next();
  };
}
