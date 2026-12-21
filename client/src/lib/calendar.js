/** A link that adds the interview to the candidate's Google Calendar. */

const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function calendarEvent(o) {
  const start = new Date(o.scheduledAt);
  const end = new Date(start.getTime() + (o.minutes || 45) * 60_000);
  const round = o.round === 1 ? 'First' : 'Second';
  return {
    title: `${round} interview: ${o.roleTitle}`,
    details: `${round} interview for ${o.roleTitle} with ${o.interviewer}.${o.videoLink ? `\nJoin on Microsoft Teams: ${o.videoLink}` : ''}`,
    location: o.videoLink || '',
    start, end,
  };
}

export const googleUrl = (e) => `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${stamp(e.start)}/${stamp(e.end)}`, details: e.details, location: e.location })}`;
