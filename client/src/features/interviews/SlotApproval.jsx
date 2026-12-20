import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useRun } from '../../api/hooks';
import { Icon } from '../../components/ui/Icon';
import { fullSlot } from '../../lib/format';
import { slotLinkOf } from '../../lib/interviews';
import { useBusy } from '../../lib/useBusy';

const pad = (n) => String(n).padStart(2, '0');
/** ISO time to the value a datetime-local input wants, in the browser's time zone. */
const toLocalInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** The interviewer reviews the times that were proposed automatically, then approves them: the candidate is sent the choice. */
export function SlotApproval({ interview, onDone }) {
  const run = useRun();
  const [picked, setPicked] = useState(interview.proposed_slots.map(toLocalInput)); // editable, in the browser's time zone
  const [busy, guard] = useBusy();
  const [result, setResult] = useState(null);
  const change = (n, v) => setPicked(picked.map((x, k) => (k === n ? v : x)));
  const valid = picked.length > 0 && picked.every((v) => v && new Date(v) > new Date()) && new Set(picked).size === picked.length;
  const approve = async () => {
    const r = await guard(() => run(() => api.interviews.respond(interview.id, { approve: true, slots: picked.map((v) => new Date(v).toISOString()) }), (x) => (x.emailed ? 'Approved. The times were emailed to the candidate.' : 'Approved. Share the link with the candidate.')));
    if (r) setResult(r);
  };
  const decline = async () => { if (await guard(() => run(() => api.interviews.respond(interview.id, { approve: false }), 'Declined. The team will pick another interviewer.'))) onDone?.(); };

  if (result) {
    return (
      <div className="next"><h4>Times approved</h4>
        <p className="sub">{result.emailed ? 'The times were emailed to the candidate.' : `The email was not sent${result.emailNote ? ` (${result.emailNote})` : ''}. Share this link with the candidate:`}</p>
        {!result.emailed && <div className="row"><input className="in" readOnly value={result.link} style={{ marginTop: 0 }} onFocus={(e) => e.target.select()} /><button className="btn sm" onClick={() => navigator.clipboard?.writeText(result.link)}>Copy</button></div>}
      </div>
    );
  }
  const past = (v) => !v || new Date(v) <= new Date();
  const dupe = (v, n) => v && picked.findIndex((x) => x === v) !== n;
  return (
    <div className="next tsa">
      <h4>Approve interview times</h4>
      <p className="sub" style={{ margin: '0 0 14px' }}>Times are 45 minutes and were picked from your free time. Change, remove or add a time, then approve. The candidate only sees them after you approve.</p>
      <div className="tslots">
        {picked.map((v, n) => (
          <div key={n} className={`tslot${past(v) || dupe(v, n) ? ' bad' : ''}`}>
            <span className="tn">{n + 1}</span>
            <div className="tw">
              {v && !past(v) ? <><b>{fullSlot(new Date(v).toISOString())}</b></> : <b>Pick a future time</b>}
              {dupe(v, n) && <small className="errtxt">Already listed</small>}
            </div>
            <input className="in tin" type="datetime-local" step={900} aria-label={`Time ${n + 1}`} value={v} disabled={busy} onChange={(e) => change(n, e.target.value)} />
            {picked.length > 1 ? <button type="button" className="xbtn" aria-label={`Remove time ${n + 1}`} title="Remove" disabled={busy} onClick={() => setPicked(picked.filter((_, k) => k !== n))}><Icon name="x" /></button> : <span />}
          </div>
        ))}
      </div>
      {picked.length < 5 && <button type="button" className="btn sm" style={{ marginTop: 10 }} disabled={busy} onClick={() => setPicked([...picked, ''])}>+ Add a time</button>}
      <p className="note" style={{ margin: '14px 0 0' }}>The Microsoft Teams meeting is created after the candidate chooses a time. Its link is then emailed to both you and the candidate, and the meeting is added to your calendar.</p>
      <div className="tact">
        <button className="btn accent" disabled={busy || !valid} onClick={approve}>{busy ? 'Working…' : 'Approve and send to candidate'}</button>
        <button className="btn danger" disabled={busy} onClick={decline}>Decline</button>
      </div>
    </div>
  );
}
