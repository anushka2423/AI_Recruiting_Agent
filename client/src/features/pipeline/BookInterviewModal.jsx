import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useRun } from '../../api/hooks';
import { Modal } from '../../components/ui/Modal';
import { INTERVIEWERS } from '../../lib/constants';

/** Pick a date and a time, then press Save: the choice only counts once it is saved. Value is "YYYY-MM-DDTHH:mm". */
function DateTimePick({ value, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState(value.slice(0, 10));
  const [t, setT] = useState(value.slice(11, 16) || '10:00');
  const today = new Date().toISOString().slice(0, 10);
  const label = value ? new Date(value).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Not chosen yet';
  const save = () => { onChange(`${d}T${t}`); setOpen(false); };
  return (
    <div className="f">
      Date and time
      <div className="row between box" style={{ marginTop: 6, padding: '10px 12px' }}>
        <span style={{ fontSize: 14 }}>{label}</span>
        <button type="button" className="btn sm" disabled={disabled} onClick={() => setOpen((o) => !o)}>{value ? 'Change' : 'Choose'}</button>
      </div>
      {open && (
        <div className="box" style={{ marginTop: 8 }}>
          <div className="grid2">
            <label className="f">Date<input className="in" type="date" min={today} value={d} onChange={(e) => setD(e.target.value)} /></label>
            <label className="f">Time<input className="in" type="time" value={t} onChange={(e) => setT(e.target.value)} /></label>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', marginTop: 10 }}>
            <button type="button" className="btn sm" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn sm accent" disabled={!d || !t} onClick={save}>Save date</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Schedule the first or second interview from here. No invites are sent yet. */
export function BookInterviewModal({ application, round, onClose, onBooked }) {
  const run = useRun();
  const names = INTERVIEWERS[round] || [];
  const second = round === 2;
  const [interviewer, setInterviewer] = useState(names.length === 1 ? names[0] : '');
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!when) return;
    setBusy(true);
    const body = { round, interviewer, scheduledAt: new Date(when).toISOString() };
    const r = await run(() => api.applications.bookInterview(application.id, body), `${second ? 'Second' : 'First'} interview scheduled with ${interviewer}.`);
    setBusy(false);
    if (r) { onClose(); onBooked?.(); }
  };

  return (
    <Modal small title={`Schedule ${second ? 'second' : 'first'} interview · ${application.candidate.full_name}`} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="sub" style={{ margin: 0 }}>Choose the interviewer and when the {second ? 'second' : 'first'} interview will happen. Invites are not sent from this app yet.</p>
        <label className="f">Interviewer<select className="in" required disabled={busy} value={interviewer} onChange={(e) => setInterviewer(e.target.value)}><option value="" disabled>Choose an interviewer</option>{names.map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <DateTimePick value={when} onChange={setWhen} disabled={busy} />
        <button className="btn accent" disabled={busy || !when || !interviewer}>{busy ? 'Saving…' : 'Schedule interview'}</button>
        {!when && <p className="note" style={{ margin: 0 }}>Choose a date and press “Save date” first.</p>}
      </form>
    </Modal>
  );
}
