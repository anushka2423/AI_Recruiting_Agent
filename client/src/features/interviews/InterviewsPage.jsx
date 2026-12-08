import { useMemo, useState } from 'react';
import { useInterviews } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { QueryState } from '../../components/ui/Working';
import { timeOf } from '../../lib/format';
import { CandidateDrawer } from '../pipeline/CandidateDrawer';

const startOfWeek = (d) => { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); x.setHours(0, 0, 0, 0); return x; };

export function InterviewsPage() {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const start = useMemo(() => { const s = startOfWeek(new Date()); s.setDate(s.getDate() + offset * 7); return s; }, [offset]);
  const end = useMemo(() => { const e = new Date(start); e.setDate(e.getDate() + 7); return e; }, [start]);
  const q = useInterviews({ from: start.toISOString(), to: end.toISOString() });
  const days = [0, 1, 2, 3, 4].map((i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d; });
  const label = `${days[0].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} to ${days[4].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;

  return (
    <>
      <PageHead over="First and second interviews" title="Interviews" lede="Interviews your team has arranged. Open one to add feedback.">
        <button className="btn sm" onClick={() => setOffset(offset - 1)}>Previous week</button>
        <button className="btn sm" onClick={() => setOffset(0)} disabled={offset === 0}>This week</button>
        <button className="btn sm" onClick={() => setOffset(offset + 1)}>Next week</button>
      </PageHead>
      <p className="note">{label}</p>
      <QueryState query={q}>
        {(items) => (
          <div className="sec week">
            {days.map((d) => {
              const mine = items.filter((i) => new Date(i.scheduled_at).toDateString() === d.toDateString());
              return (
                <div className="day" key={d.toISOString()}>
                  <h4>{d.toLocaleDateString('en-GB', { weekday: 'short' })}<b>{d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</b></h4>
                  {mine.map((i) => {
                    const done = i.status === 'completed';
                    return (
                      <button key={i.id} className="ev2" style={{ display: 'block', width: '100%', textAlign: 'left', font: 'inherit', cursor: 'pointer' }} onClick={() => setOpen(i.application.id)}>
                        <span className="t">{timeOf(i.scheduled_at)}</span> · {i.application.candidate.full_name}
                        <small>{i.application.role.title} · {i.interviewer}</small>
                        <span className={`chip ${done ? 'ok' : 'warn'}`}>{i.round === 1 ? 'First' : 'Second'} interview · {done ? 'Feedback in' : 'Feedback due'}</span>
                      </button>
                    );
                  })}
                  {!mine.length && <div className="note">No interviews</div>}
                </div>
              );
            })}
          </div>
        )}
      </QueryState>
      <div className="sec cols">
        <div className="card"><h2>Recording</h2><p className="sub">Record and write up calls only after telling the candidate, in the invite and at the start of the call.</p></div>
        <div className="card"><h2>Coming later</h2><p className="sub">Checking calendars, offering time slots, sending invites and reminders are not part of this version. Arrange interviews as you do today and record them here.</p></div>
      </div>
      {open && <CandidateDrawer applicationId={open} onClose={() => setOpen(null)} />}
    </>
  );
}
