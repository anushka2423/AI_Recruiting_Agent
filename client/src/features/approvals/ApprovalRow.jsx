import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/endpoints';
import { useInterviewers, useRun, useSettings } from '../../api/hooks';
import { useToast } from '../../components/ui/Toast';
import { Icon } from '../../components/ui/Icon';
import { timeAgo } from '../../lib/format';
import { DecisionSummary } from '../interviews/DecisionSummary';
import { useBusy } from '../../lib/useBusy';

export const APPROVAL_LABEL = { jd: 'Job description', rejection_message: 'Decline email', interview_decision: 'Interview decision', shortlist: 'Shortlisted' };

export function ApprovalRow({ approval: a, inDrawer = false }) {
  const nav = useNavigate();
  const run = useRun();
  const qc = useQueryClient();
  const paused = useSettings().data?.paused;
  const [approving, guard] = useBusy();
  const people = useInterviewers(); // everyone set up as an interviewer; HR's choice for the role is the starting pick
  const [picked, setPicked] = useState('');
  const toast = useToast();
  const shortlist = a.type === 'shortlist';
  // Approving "move ahead" after the first interview also books the second interview: pick the interviewer, approve, then send for their approval.
  const second = a.type === 'interview_decision' && a.interview?.round === 1 && a.interview?.decision === 'advance';
  const round = second ? 2 : 1;
  const roleDefault = a.role?.[round === 1 ? 'interviewer1_id' : 'interviewer2_id'];
  const list = (people.data || []).filter((p) => p.levels?.includes(round) || p.id === roleDefault); // the role's own pick is always allowed
  const who = picked || (list.some((p) => p.id === roleDefault) ? roleDefault : '');
  const whoName = list.find((p) => p.id === who)?.name;
  const askInterviewer = shortlist || second;
  const review = () => nav(a.type === 'jd' ? `/roles/${a.role_id}?tab=jd` : `/roles/${a.role_id}?tab=cands&c=${a.application_id}`);

  /** Approve, then send the chosen interviewer an email to confirm the times. The candidate is told only after the interviewer approves. */
  const approveAndSend = async () => {
    if (!who) { toast.error('Please choose who will take the interview.'); return; }
    try {
      if (second) await api.approvals.approve(a.id);
      const r = await api.applications.bookInterview(a.application.id, { round, interviewerId: who });
      await qc.invalidateQueries();
      const iv = r.interview || {};
      if (iv.interviewerEmailed) toast.success(`Approved. ${whoName} was emailed to confirm the interview times.`);
      else toast.error(`Approved, but the email to ${whoName} was not sent${iv.emailNote ? `: ${iv.emailNote}` : ''}. They can still see it under Interviews.`);
      if (iv.calendarNote) toast(iv.calendarNote);
    } catch (err) { await qc.invalidateQueries(); toast.error(err); }
  };
  return (
    <div className={`ap ${askInterviewer ? 'withwho' : ''} ${inDrawer ? 'indrawer' : ''}`}>
      {!inDrawer && <div className="ico"><Icon name="lock" /></div>}
      <div style={{ minWidth: 0 }}>
        <b>{APPROVAL_LABEL[a.type]}{inDrawer ? '' : ` · ${a.role?.title}`}</b>
        <small>{a.summary} · {timeAgo(a.created_at)}</small>
        {a.type === 'interview_decision' && a.interview && <DecisionSummary interview={a.interview} />}
      </div>
      {askInterviewer && (
        <label className="who">
          <span>{round === 1 ? 'First' : 'Second'} interviewer</span>
          <select className="in" value={who} disabled={approving || people.isLoading} onChange={(e) => setPicked(e.target.value)} aria-label="Interviewer for this candidate">
            <option value="" disabled>{people.isLoading ? 'Loading…' : 'Choose…'}</option>
            {list.map((p) => <option key={p.id} value={p.id}>{p.name}{p.designation ? ` · ${p.designation}` : ''}</option>)}
          </select>
        </label>
      )}
      <div className="row">
        {!inDrawer && <button className="btn sm" disabled={approving} onClick={review}>Review</button>}
        {a.type === 'interview_decision' && <button className="btn sm" disabled={approving} onClick={() => guard(() => run(() => api.approvals.reject(a.id), 'Not approved. A person will decide.'))}>Do not approve</button>}
        {shortlist && <button className="btn sm" disabled={approving} onClick={() => guard(() => run(() => api.approvals.reject(a.id), `${a.application?.candidate?.full_name || 'The candidate'} moved back to Applied.`))}>Decline</button>}
        {askInterviewer
          ? <button className="btn sm accent" disabled={paused || approving || !who} onClick={() => guard(approveAndSend)}>{approving ? 'Approving…' : second ? 'Approve and book second interview' : 'Approve'}</button>
          : <button className="btn sm accent" disabled={paused || approving} onClick={() => guard(() => run(() => api.approvals.approve(a.id), 'Approved.'))}>{approving ? 'Approving…' : 'Approve'}</button>}
      </div>
    </div>
  );
}
