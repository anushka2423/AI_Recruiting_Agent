import OpenAI from 'openai';
import { env, aiConfigured } from '../config/env.js';
import { AppError } from './errors.js';

let client;

/** Shared OpenAI client. The key stays on the server; the browser never sees it. */
export function openai() {
  if (!aiConfigured) {
    throw new AppError(503, 'ai_not_configured', 'The AI is not configured. Set OPENAI_API_KEY.');
  }
  client ??= new OpenAI({ apiKey: env.OPENAI_API_KEY });
  return client;
}
