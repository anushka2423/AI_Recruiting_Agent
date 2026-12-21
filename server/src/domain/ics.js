/** A calendar file (.ics) for one interview, so the candidate can add it to Google, Outlook or Apple calendar. */

const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const esc = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

/** Lines longer than 75 characters must be folded onto continuation lines that start with a space. */
const fold = (line) => (line.match(/.{1,73}/g) || ['']).map((part, n) => (n ? ` ${part}` : part)).join('\r\n');

export function interviewIcs({ uid, title, description = '', location = '', start, minutes = 45 }) {
  const end = new Date(new Date(start).getTime() + minutes * 60_000);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hiring Assistant//Interview//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${uid}@hiring-assistant`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(description)}`, ...(location ? [`LOCATION:${esc(location)}`] : []),
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:Interview starts in 15 minutes', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
