import Anthropic from '@anthropic-ai/sdk';
import { env, claudeConfigured } from '../config/env.js';
import { AppError } from './errors.js';

let client;

/** Shared Anthropic client. Configuration only: no agent or workflow code uses it yet (see docs/DECISIONS.md). */
export function claude() {
  if (!claudeConfigured) {
    throw new AppError(503, 'claude_not_configured', 'Claude is not configured. Set ANTHROPIC_API_KEY.');
  }
  client ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return client;
}
