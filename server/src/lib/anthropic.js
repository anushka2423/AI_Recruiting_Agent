import AnthropicFoundry from '@anthropic-ai/foundry-sdk';
import { env, aiConfigured } from '../config/env.js';
import { AppError } from './errors.js';

let client;

/** The Foundry endpoint as the SDK wants it: the resource's `/anthropic/` base, without `/v1/messages`. */
export const foundryBaseUrl = () => `${env.FOUNDRY_ENDPOINT.replace(/\/+$/, '').replace(/\/v1\/messages$/, '')}/`;

/** Shared Claude client (Microsoft Foundry). The key stays on the server; the browser never sees it. */
export function anthropic() {
  if (!aiConfigured) {
    throw new AppError(503, 'ai_not_configured', 'The AI is not configured. Set FOUNDRY_API_KEY and FOUNDRY_ENDPOINT.');
  }
  client ??= new AnthropicFoundry({ apiKey: env.FOUNDRY_API_KEY, baseURL: foundryBaseUrl() });
  return client;
}
