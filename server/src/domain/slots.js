/**
 * Proposes interview times automatically. Pure function so it is easy to test.
 * Rules: 45-minute interviews, starting the day after booking, on the nearest weekday that has free times. All the
 * slots come from that day if it has enough free times (spread across 2pm to 8pm, team time zone); otherwise the rest
 * come from the following weekdays. Never over a time the interviewer is already busy.
 */
export const SLOT_MIN = 45;
export const WINDOW = { startHour: 14, endHour: 20 }; // an interview must start at or after 14:00 and end by 20:00
const PREFERRED = [14 * 60, 16 * 60 + 30, 19 * 60]; // minutes after midnight: early, middle and late in the window
const MIN = 60_000;

/** busy entries are an ISO start (taken to last `durationMin`) or { start, end }. Returns [startMs, endMs] pairs. */
export function busyIntervals(busy = [], durationMin = SLOT_MIN) {
  return busy.map((b) => (typeof b === 'object' && b ? [new Date(b.start).getTime(), new Date(b.end).getTime()] : [new Date(b).getTime(), new Date(b).getTime() + durationMin * MIN]))
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e));
}

/** True when a `durationMin` interview starting at `start` overlaps any busy time. */
export function overlaps(start, busy, durationMin = SLOT_MIN) {
  const s = new Date(start).getTime();
  return busyIntervals(busy, durationMin).some(([bs, be]) => s < be && bs < s + durationMin * MIN);
}

export function proposeSlots({ now = new Date(), busy = [], count = 3, tzOffsetMin = 330, durationMin = SLOT_MIN, daysAhead = 21 } = {}) {
  const intervals = busyIntervals(busy, durationMin);
  const clash = (start) => intervals.some(([bs, be]) => start < be && bs < start + durationMin * MIN);
  const lastStart = WINDOW.endHour * 60 - durationMin;
  // other start times, nearest to the preferred ones first, on a 15-minute grid
  const grid = [];
  for (let m = WINDOW.startHour * 60; m <= lastStart; m += 15) grid.push(m);
  const out = [];
  // The nearest day with free times comes first, and one day can give all the slots: tomorrow's early, middle and late
  // times if they are free, then the next free times on that day, and only then the following weekday.
  for (let d = 1; d <= daysAhead && out.length < count; d++) { // d = 1 is the day after booking
    const local = new Date(now.getTime() + tzOffsetMin * MIN + d * 86_400_000); // "wall clock" in the team's zone, read with getUTC*
    const dow = local.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const dayStart = (m) => Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 0, m) - tzOffsetMin * MIN;
    const picked = [];
    const free = (m) => { const st = dayStart(m); return !clash(st) && picked.every((p) => Math.abs(p - m) >= durationMin); };
    // preferred spread first, then any other free time nearest to them
    const order = [...PREFERRED.filter((m) => m <= lastStart), ...grid.filter((m) => !PREFERRED.includes(m)).sort((x, y) => Math.min(...PREFERRED.map((p) => Math.abs(x - p))) - Math.min(...PREFERRED.map((p) => Math.abs(y - p))))];
    for (const m of order) {
      if (out.length + picked.length >= count) break;
      if (free(m)) picked.push(m);
    }
    out.push(...picked.sort((x, y) => x - y).map((m) => new Date(dayStart(m)).toISOString()));
  }
  return out;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n) => String(n).padStart(2, '0');

/** "Tuesday, 6 January, 14:00–14:45 (UTC+05:30)" in the team's time zone, for emails. */
export function slotText(iso, tzOffsetMin = 330, durationMin = SLOT_MIN) {
  const at = (ms) => new Date(ms + tzOffsetMin * MIN);
  const s = at(new Date(iso).getTime());
  const e = at(new Date(iso).getTime() + durationMin * MIN);
  const sign = tzOffsetMin < 0 ? '-' : '+';
  const a = Math.abs(tzOffsetMin);
  return `${DAYS[s.getUTCDay()]}, ${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]}, ${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())}–${pad(e.getUTCHours())}:${pad(e.getUTCMinutes())} (UTC${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)})`;
}
