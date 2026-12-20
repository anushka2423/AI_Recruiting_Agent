import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useInterviewers, useRun } from '../../api/hooks';
import { Modal } from '../../components/ui/Modal';

/**
 * Ask for the first or second interview. Times are proposed automatically from the interviewer's free slots;
 * the interviewer approves them, and only then is the candidate sent the choice.
 */
export function BookInterviewModal({ application, round, onClose, onBooked, beforeSubmit, intro, submitLabel }) {
  const run = useRun();
  const people = useInterviewers(round);
  const interviewers = people.data || [];
  const second = round === 2;
  const [interviewerId, setInterviewerId] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    if (beforeSubmit && !(await beforeSubmit())) { setBusy(false); return; } // e.g. approve the decision first; stop if that fails
    const name = interviewers.find((p) => p.id === interviewerId)?.name;
    const r = await run(() => api.applications.bookInterview(application.id, { round, interviewerId }), `Sent to ${name}. Times were proposed automatically and wait for their approval.`);
    setBusy(false);
    if (r) { onClose(); onBooked?.(); }
  };

  return (
    <Modal small title={`${second ? 'Second' : 'First'} interview · ${application.candidate.full_name}`} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="sub" style={{ margin: 0 }}>{intro || 'Choose the interviewer. Free times are picked for you automatically. The interviewer approves them, and then the candidate is sent the times to choose from.'}</p>
        <label className="f">Interviewer<select className="in" required disabled={busy || people.isLoading} value={interviewerId} onChange={(e) => setInterviewerId(e.target.value)}><option value="" disabled>{people.isLoading ? 'Loading…' : 'Choose an interviewer'}</option>{interviewers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {!people.isLoading && !interviewers.length && <p className="note" style={{ margin: 0 }}>No one is set up for {second ? 'second' : 'first'} interviews yet. An admin can add this on the Team page.</p>}
        <button className="btn accent" disabled={busy || !interviewerId}>{busy ? 'Sending…' : submitLabel || 'Send for interviewer approval'}</button>
      </form>
    </Modal>
  );
}
