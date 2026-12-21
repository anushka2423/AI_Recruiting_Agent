import { env } from '../config/env.js';
import { calendarConfigured, graphMail } from './calendar.js';

const viaGraph = () => Boolean(calendarConfigured && env.AZURE_MAIL_SENDER);
export const mailConfigured = viaGraph() || Boolean(env.RESEND_API_KEY && env.MAIL_FROM);

/** Sends one plain-text email (optionally with attachments [{ name, buffer, contentType }]): through Microsoft 365 when AZURE_MAIL_SENDER is set, else Resend. Returns { sent } and never throws. */
export async function sendMail({ to, subject, text, attachments = [] }) {
  if (!mailConfigured) return { sent: false, reason: 'Email is not set up (AZURE_MAIL_SENDER, or RESEND_API_KEY and MAIL_FROM).' };
  try {
    if (viaGraph()) {
      await graphMail(env.AZURE_MAIL_SENDER, { to, subject, text, attachments });
      return { sent: true };
    }
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, ...(attachments.length ? { attachments: attachments.map((a) => ({ filename: a.name, content: a.buffer.toString('base64') })) } : {}) }),
    });
    if (!res.ok) return { sent: false, reason: `The email service answered ${res.status}.` };
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: String(err.message).slice(0, 160) };
  }
}
