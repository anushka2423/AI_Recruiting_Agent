import { env, apifyConfigured } from '../config/env.js';
import { AppError } from './errors.js';

/**
 * Run an Apify actor and wait for its results (one request, up to `timeoutSecs`).
 * Returns the dataset items. The token is sent in a header and never appears in errors or logs.
 */
export async function runActor({ actorId, input, limit, timeoutSecs = 120 }) {
  if (!apifyConfigured) throw new AppError(503, 'apify_not_configured', 'Profile search is not set up. Add APIFY_TOKEN to server/.env.');
  const url = `${env.APIFY_BASE_URL}/acts/${encodeURIComponent(actorId.replace('/', '~'))}/run-sync-get-dataset-items?timeout=${timeoutSecs}&limit=${limit}`;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.APIFY_TOKEN}` },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout((timeoutSecs + 15) * 1000),
    });
  } catch (err) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new AppError(504, 'apify_unreachable', timedOut ? 'The search took too long. Try a narrower search.' : 'Could not reach Apify. Check the connection and try again.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = String(body?.error?.message || '').slice(0, 200);
    if (res.status === 401 || res.status === 403) throw new AppError(502, 'apify_auth', 'Apify did not accept the token. Check APIFY_TOKEN in server/.env.');
    if (res.status === 402) throw new AppError(502, 'apify_credit', 'The Apify account has no credit left for this search.');
    if (res.status === 404) throw new AppError(502, 'apify_actor', `Apify could not find the actor ${actorId}. Check APIFY_ACTOR_ID.`);
    if (res.status === 400) throw new AppError(502, 'apify_input', `Apify did not accept the search${detail ? `: ${detail}` : '.'}`);
    throw new AppError(502, 'apify_error', `Apify returned an error (${res.status}). Try again in a moment.`);
  }
  const items = await res.json().catch(() => null);
  if (!Array.isArray(items)) throw new AppError(502, 'apify_error', 'Apify returned something unexpected.');
  return items;
}
