import { env } from '../config/env.js';

/**
 * Microsoft 365 calendars through Microsoft Graph, using an Azure app registration (client credentials).
 * Needs the application permissions Calendars.ReadWrite (and Mail.Send if AZURE_MAIL_SENDER is used) with admin consent.
 * Every function here is safe to call when Azure is not set up: it reports `configured: false` and does nothing.
 */
export const calendarConfigured = Boolean(env.AZURE_TENANT_ID && env.AZURE_CLIENT_ID && env.AZURE_CLIENT_SECRET);

const GRAPH = 'https://graph.microsoft.com/v1.0';
let token = { value: null, expires: 0 };

async function accessToken() {
  if (token.value && Date.now() < token.expires - 60_000) return token.value;
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(env.AZURE_TENANT_ID)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.AZURE_CLIENT_ID, client_secret: env.AZURE_CLIENT_SECRET, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`Microsoft sign-in failed (${res.status}${json.error_description ? `: ${String(json.error_description).split('\r')[0]}` : ''})`);
  token = { value: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return token.value;
}

async function graph(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`${GRAPH}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204 || res.status === 202) return {};
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Microsoft Graph answered ${res.status}${json.error?.message ? `: ${String(json.error.message).slice(0, 160)}` : ''}`);
  return json;
}

const utc = (s) => new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`).toISOString();

/**
 * The times `email` is busy (busy, tentative, out of office) between `from` and `to`.
 * Returns { configured, busy: [{ start, end }] } and throws on a Graph error, so callers choose how to fail.
 */
export async function busyTimes(email, from, to) {
  if (!calendarConfigured) return { configured: false, busy: [] };
  const out = await graph(`/users/${encodeURIComponent(email)}/calendar/getSchedule`, {
    method: 'POST', headers: { Prefer: 'outlook.timezone="UTC"' },
    body: { schedules: [email], startTime: { dateTime: new Date(from).toISOString().slice(0, 19), timeZone: 'UTC' }, endTime: { dateTime: new Date(to).toISOString().slice(0, 19), timeZone: 'UTC' }, availabilityViewInterval: 15 },
  });
  const sched = out.value?.[0];
  if (sched?.error) throw new Error(`Could not read ${email}'s calendar: ${sched.error.message || sched.error.responseCode}`);
  const busy = (sched?.scheduleItems || []).filter((i) => i.status !== 'free').map((i) => ({ start: utc(i.start.dateTime), end: utc(i.end.dateTime) }));
  return { configured: true, busy };
}

/** Puts a "busy" interview on the interviewer's calendar. Returns { configured, id }. */
export async function lockSlot(email, { subject, start, end, body, location }) {
  if (!calendarConfigured) return { configured: false, id: null };
  const ev = await graph(`/users/${encodeURIComponent(email)}/events`, {
    method: 'POST',
    body: {
      subject, body: { contentType: 'text', content: body || '' }, showAs: 'busy', reminderMinutesBeforeStart: 15,
      start: { dateTime: new Date(start).toISOString().slice(0, 19), timeZone: 'UTC' }, end: { dateTime: new Date(end).toISOString().slice(0, 19), timeZone: 'UTC' },
      ...(location ? { location: { displayName: location } } : {}),
    },
  });
  return { configured: true, id: ev.id };
}

const iso = (t) => new Date(t).toISOString().slice(0, 19);

/**
 * Creates the interview's Microsoft Teams meeting: a calendar event on the interviewer's calendar with a Teams link.
 * Called once the candidate has chosen a time; the interviewer is shown as busy for it.
 * Returns { configured, id, joinUrl }. Throws on a Graph error.
 */
export async function createTeamsEvent(email, { subject, start, end, body }) {
  if (!calendarConfigured) return { configured: false, id: null, joinUrl: null };
  const ev = await graph(`/users/${encodeURIComponent(email)}/events`, {
    method: 'POST',
    body: {
      subject, body: { contentType: 'text', content: body || '' }, showAs: 'busy', reminderMinutesBeforeStart: 15,
      start: { dateTime: iso(start), timeZone: 'UTC' }, end: { dateTime: iso(end), timeZone: 'UTC' },
      isOnlineMeeting: true, onlineMeetingProvider: 'teamsForBusiness',
    },
  });
  return { configured: true, id: ev.id, joinUrl: ev.onlineMeeting?.joinUrl || null };
}

/** Sends a plain-text email as `sender` through Graph (needs Mail.Send). */
export async function graphMail(sender, { to, subject, text, attachments = [] }) {
  await graph(`/users/${encodeURIComponent(sender)}/sendMail`, {
    method: 'POST',
    body: { message: { subject, body: { contentType: 'text', content: text }, toRecipients: [{ emailAddress: { address: to } }],
      ...(attachments.length ? { attachments: attachments.map((a) => ({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.name, contentType: a.contentType || 'application/pdf', contentBytes: a.buffer.toString('base64') })) } : {}) }, saveToSentItems: true },
  });
}
