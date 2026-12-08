import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useRun } from '../../api/hooks';
import { Modal } from '../../components/ui/Modal';
import { INTERVIEWERS } from '../../lib/constants';

/** Record an interview a person has arranged. (Calendar and invite automation is a later phase.) */
export function BookInterviewModal({ application, round, onClose, onBooked }) {
  const run = useRun();
  const names = INTERVIEWERS[round] || [];
  const [interviewer, setInterviewer] = useState(names.length === 1 ? names[0] : '');
  const [when, setWhen] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const body = { round, interviewer, scheduledAt: new Date(when).toISOString(), ...(round !== 1 && link ? { videoLink: link } : {}) };
    const r = await run(() => api.applications.bookInterview(application.id, body), `${round === 1 ? 'First' : 'Second'} interview recorded with ${interviewer}.`);
    setBusy(false);
    if (r) { onClose(); onBooked?.(); }
  };

  return (
    <Modal small title={`${round === 1 ? 'First' : 'Second'} interview · ${application.candidate.full_name}`} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="sub" style={{ margin: 0 }}>Enter the details of the interview you have arranged. Invites are not sent from this app yet.</p>
        <label className="f">Interviewer<select className="in" required value={interviewer} onChange={(e) => setInterviewer(e.target.value)}><option value="" disabled>Choose an interviewer</option>{names.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label className="f">Date and time<input className="in" type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} /></label>
        {round !== 1 && <label className="f">Video link (optional)<input className="in" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label>}
        <button className="btn accent" disabled={busy}>Save interview</button>
      </form>
    </Modal>
  );
}
