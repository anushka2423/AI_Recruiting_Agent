import { useMemo, useState } from 'react';
import { useInterviews } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { QueryState } from '../../components/ui/Working';
import { timeOf } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { CandidateDrawer } from '../pipeline/CandidateDrawer';
import { InterviewFeedbackDrawer } from './InterviewFeedbackDrawer';
import { PendingInterviews } from './PendingInterviews';

const startOfWeek = (d) => { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); x.setHours(0, 0, 0, 0); return x; };

export function InterviewsPage() {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(null);
  const { user, restricted } = useAuth();
  // Interviewers act on their own interviews in a small view; the hiring team uses the full candidate view.
  const mineOnly = (i) => restricted || i.interviewer_id === user?.id;
  const start = useMemo(() => { const s = startOfWeek(new Date()); s.setDate(s.getDate() + offset * 7); return s; }, [offset]);
  const end = useMemo(() => { const e = new Date(start); e.setDate(e.getDate() + 7); return e; }, [start]);
  const q = useInterviews({ from: start.toISOString(), to: end.toISOString() });
  const days = [0, 1, 2, 3, 4].map((i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d; });
  const label = `${days[0].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} to ${days[4].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;

  return (
    <>
      <PageHead over="First and second interviews" title="Interviews" lede={restricted ? 'Your interviews. Approve times, then give feedback after the call.' : 'Interviews your team has arranged. Open one to add feedback.'}>
        <button className="btn sm" onClick={() => setOffset(offset - 1)}>Previous week</button>
        <button className="btn sm" onClick={() => setOffset(0)} disabled={offset === 0}>This week</button>
        <button className="btn sm" onClick={() => setOffset(offset + 1)}>Next week</button>
      </PageHead>
      <PendingInterviews onOpen={(i) => setOpen(i)} />
      <p className="weeklabel">{label}</p>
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
                      <button key={i.id} className="ev2" style={{ display: 'block', width: '100%', textAlign: 'left', font: 'inherit', cursor: 'pointer' }} onClick={() => setOpen(i)}>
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
      {!restricted && <div className="sec cols">
        <div className="card"><h2>Recording</h2><p className="sub">Record and write up calls only after telling the candidate, in the invite and at the start of the call.</p></div>
        <div className="card"><h2>How booking works</h2><p className="sub">Choose an interviewer on a shortlisted candidate. Free times are proposed automatically, the interviewer approves them, and the candidate is then sent the times to choose from.</p></div>
      </div>}
      {open && (mineOnly(open)
        ? <InterviewFeedbackDrawer interview={open} onClose={() => setOpen(null)} />
        : <CandidateDrawer applicationId={open.application.id} onClose={() => setOpen(null)} />)}
    </>
  );
}
