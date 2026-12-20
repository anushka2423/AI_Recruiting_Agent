import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/endpoints';
import { useApplication, useRole, useRun } from '../../api/hooks';
import { Chip } from '../../components/ui/Chip';
import { Icon } from '../../components/ui/Icon';
import { slotLabel } from '../../lib/format';
import { ResumeViewer } from '../pipeline/ResumeViewer';
import { DecisionSummary } from './DecisionSummary';
import { AiLock, FeedbackForm } from './FeedbackForm';
import { SlotApproval } from './SlotApproval';

/** An interviewer's view of one interview: the candidate, approve times, or give feedback. Nothing else. */
export function InterviewFeedbackDrawer({ interview, onClose }) {
  const run = useRun();
  const appQ = useApplication(interview.application.id);
  const roleQ = useRole(interview.application.role.id);
  const [viewing, setViewing] = useState(false);
  const [locked, setLocked] = useState(false); // the AI is working
  const app = appQ.data;
  // Always show the freshest copy of this interview (it changes when times are approved or feedback is saved).
  const live = app?.interviews?.find((i) => i.id === interview.id) || interview;

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !locked && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, locked]);

  const criteria = useMemo(() => {
    const v = roleQ.data?.versions?.find((x) => x.status === 'approved') || roleQ.data?.versions?.[0];
    return (v?.criteria || []).filter((c) => !c.is_knockout).sort((a, b) => a.position - b.position).map((c) => c.name).slice(0, 5);
  }, [roleQ.data]);

  const name = interview.application.candidate.full_name;
  return (
    <>
      <div className="scrim" onClick={() => !locked && onClose()} />
      <aside className="drawer" aria-label="Interview" aria-busy={locked}>
        <AiLock show={locked} />
        <button className="btn sm x" aria-label="Close" disabled={locked} onClick={onClose}><Icon name="x" /></button>
        <h2 style={{ fontSize: 22, letterSpacing: '-.02em', marginTop: 8 }}>{name}</h2>
        <div className="sub" style={{ margin: '0 0 12px' }}>{interview.application.role.title} · {interview.round === 1 ? 'First' : 'Second'} interview · {slotLabel(live.scheduled_at)}</div>
        <div className="row" style={{ marginBottom: 16 }}>
          <Chip tone={live.status === 'completed' ? 'ok' : 'warn'}>{{ awaiting_interviewer: 'Waiting for you to approve times', awaiting_candidate: 'Waiting for the candidate to choose a time', scheduled: 'Feedback due', completed: 'Feedback in' }[live.status] || live.status}</Chip>
          {app?.resume_path && <button className="btn sm" type="button" onClick={() => setViewing(true)}><Icon name="file" /> View resume</button>}
          {live.scorecard?.transcript && <button className="btn sm" type="button" onClick={async () => { const r = await run(() => api.interviews.transcriptUrl(live.id)); if (r) window.open(r.url, '_blank', 'noopener'); }}><Icon name="upload" /> Call write-up</button>}
        </div>
        {live.status === 'awaiting_interviewer' && <SlotApproval interview={live} onDone={onClose} />}
        {live.status === 'awaiting_candidate' && <div className="box"><p className="sub" style={{ margin: 0 }}>You approved the times. The candidate has been sent them; the interview is booked as soon as they choose one.</p></div>}
        {live.status === 'scheduled' && <FeedbackForm interview={live} criteria={criteria} onBusy={setLocked} onDone={onClose} />}
        {live.status === 'completed' && <DecisionSummary interview={live} />}
        {live.status === 'completed' && live.scorecard?.notes && <p style={{ fontSize: 14 }}>“{live.scorecard.notes}”</p>}
        {viewing && app && <ResumeViewer application={app} onClose={() => setViewing(false)} />}
      </aside>
    </>
  );
}
