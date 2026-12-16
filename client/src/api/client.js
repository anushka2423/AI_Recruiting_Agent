import { clearSession, getSession, setSession } from '../auth/session';

const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const NETWORK = 'Cannot reach the API. Start it with `npm run dev` (or `npm run dev:server`) and check that server/.env PORT matches the proxy in client/vite.config.js.';

/** Fired when the session can no longer be renewed, so the app can send the person to the sign-in page. */
export const SIGNED_OUT_EVENT = 'ha:signed-out';

let refreshing = null;
/** Swap the refresh token for a new session. Many requests failing together share one refresh. */
function refreshSession() {
  const s = getSession();
  if (!s?.refreshToken) return Promise.resolve(false);
  refreshing ??= fetch(BASE + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: s.refreshToken }) })
    .then(async (res) => {
      if (!res.ok) return false;
      const json = await res.json();
      setSession(json.session);
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

/** fetch with the sign-in token attached; on an expired session it refreshes once and retries. */
async function authedFetch(path, init = {}, retried = false) {
  const headers = { ...(init.headers || {}) };
  const s = getSession();
  if (s?.accessToken) headers.Authorization = `Bearer ${s.accessToken}`;
  let res;
  try {
    res = await fetch(BASE + path, { ...init, headers });
  } catch {
    throw new ApiError(0, 'network', NETWORK);
  }
  if (res.status === 401 && !retried && s?.refreshToken && !path.startsWith('/auth/login')) {
    if (await refreshSession()) return authedFetch(path, init, true);
    clearSession();
    window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  }
  return res;
}

const errorFrom = async (res) => {
  const json = await res.json().catch(() => ({}));
  const e = json.error || {};
  return new ApiError(res.status, e.code || 'error', e.message || 'Something went wrong.', e.details);
};

/** One place that talks to the Express API: attaches the sign-in token and normalises errors. */
export async function request(path, { method = 'GET', body, formData } = {}) {
  const headers = {};
  const init = { method, headers };
  if (formData) init.body = formData;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await authedFetch(path, init);
  if (!res.ok) throw await errorFrom(res);
  if (res.status === 204) return {};
  return res.json().catch(() => ({}));
}

/**
 * POST to an endpoint that answers with server-sent events and call onEvent for each one.
 * Resolves when the stream ends. Network failures raise an ApiError like request() does.
 */
export async function stream(path, onEvent) {
  const res = await authedFetch(path, { method: 'POST' });
  if (!res.ok || !res.body) throw await errorFrom(res);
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
