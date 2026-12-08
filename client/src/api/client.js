const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** One place that talks to the Express API: attaches the Supabase token and normalises errors. */
export async function request(path, { method = 'GET', body, formData } = {}) {
  const headers = {};
  const init = { method, headers };
  if (formData) init.body = formData;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(BASE + path, init);
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the API. Start it with `npm run dev` (or `npm run dev:server`) and check that server/.env PORT matches the proxy in client/vite.config.js.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json.error || {};
    throw new ApiError(res.status, e.code || 'error', e.message || 'Something went wrong.', e.details);
  }
  return json;
}

/**
 * POST to an endpoint that answers with server-sent events and call onEvent for each one.
 * Resolves when the stream ends. Network failures raise an ApiError like request() does.
 */
export async function stream(path, onEvent) {
  let res;
  try {
    res = await fetch(BASE + path, { method: 'POST' });
  } catch {
    throw new ApiError(0, 'network', 'Cannot reach the API. Start it with `npm run dev` and check that server/.env PORT matches the proxy in client/vite.config.js.');
  }
  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => ({}));
    const e = json.error || {};
    throw new ApiError(res.status, e.code || 'error', e.message || 'Something went wrong.', e.details);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (chunk.startsWith('data: ')) {
        try { onEvent(JSON.parse(chunk.slice(6))); } catch { /* ignore a broken line */ }
      }
    }
  }
}
