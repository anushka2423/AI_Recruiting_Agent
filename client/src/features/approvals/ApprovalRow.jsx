import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/endpoints';
import { useRun, useSettings } from '../../api/hooks';
import { useToast } from '../../components/ui/Toast';
import { Icon } from '../../components/ui/Icon';
import { timeAgo } from '../../lib/format';
import { DecisionSummary } from '../interviews/DecisionSummary';
import { BookInterviewModal } from '../pipeline/BookInterviewModal';
import { useBusy } from '../../lib/useBusy';

export const APPROVAL_LABEL = { jd: 'Job description', rejection_message: 'Decline email', interview_decision: 'Interview decision', shortlist: 'Shortlisted' };

export function ApprovalRow({ approval: a }) {
  const nav = useNavigate();
  const run = useRun();
  const paused = useSettings().data?.paused;
  const [approving, guard] = useBusy();
  const [booking, setBooking] = useState(false);
  const toast = useToast();
  const shortlist = a.type === 'shortlist';
  // Approving "move ahead" after the first interview also books the second interview: pick the interviewer, approve, then send for their approval.
  const second = a.type === 'interview_decision' && a.interview?.round === 1 && a.interview?.decision === 'advance';
  const approveThen = async () => {
    try { await api.approvals.approve(a.id); return true; } catch (err) { toast(err.message || 'Could not approve.'); return false; }
  };
  const review = () => nav(a.type === 'jd' ? `/roles/${a.role_id}?tab=jd` : `/roles/${a.role_id}?tab=cands&c=${a.application_id}`);
  return (
    <div className="ap">
      <div className="ico"><Icon name="lock" /></div>
      <div style={{ minWidth: 0 }}>
        <b>{APPROVAL_LABEL[a.type]} · {a.role?.title}</b>
        <small>{a.summary} · {timeAgo(a.created_at)}</small>
        {a.type === 'interview_decision' && a.interview && <DecisionSummary interview={a.interview} />}
      </div>
      <div className="row">
        <button className="btn sm" disabled={approving} onClick={review}>Review</button>
        {a.type === 'interview_decision' && <button className="btn sm" disabled={approving} onClick={() => guard(() => run(() => api.approvals.reject(a.id), 'Not approved. A person will decide.'))}>Do not approve</button>}
        {shortlist && <button className="btn sm" disabled={approving} onClick={() => guard(() => run(() => api.approvals.reject(a.id), `${a.application?.candidate?.full_name || 'The candidate'} moved back to Applied.`))}>Decline</button>}
        {shortlist || second
          ? <button className="btn sm accent" disabled={paused || approving} onClick={() => setBooking(true)}>{second ? 'Approve and book second interview' : 'Approve'}</button>
          : <button className="btn sm accent" disabled={paused || approving} onClick={() => guard(() => run(() => api.approvals.approve(a.id), 'Approved.'))}>{approving ? 'Approving…' : 'Approve'}</button>}
      </div>
      {booking && a.application && (second
        ? <BookInterviewModal application={a.application} round={2} beforeSubmit={approveThen} submitLabel="Approve and send for interviewer approval" onClose={() => setBooking(false)}
          intro="Choose who will take the second interview. Approving moves the candidate ahead. Free times are picked automatically, the interviewer approves them first, then the candidate is sent the times to choose from." />
        : <BookInterviewModal application={a.application} round={1} onClose={() => setBooking(false)} />)}
    </div>
  );
}
