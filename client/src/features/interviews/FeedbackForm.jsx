import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useRun } from '../../api/hooks';
import { Chip } from '../../components/ui/Chip';
import { slotLabel } from '../../lib/format';
import { useBusy } from '../../lib/useBusy';

/** Covers the whole page while the AI works, so nothing can be changed or closed until it has answered. */
export function AiLock({ show }) {
  if (!show) return null;
  return (
    <div className="ai-lock" role="alert" aria-busy="true" aria-live="assertive">
      <div className="card"><span className="spin big" /><h3>The AI is reading the call</h3><p>It is checking the write-up against the job description. This can take up to a minute. Please keep this page open.</p></div>
    </div>
  );
}

function AiResult({ ai, changed }) {
  return (
    <div className="box" style={{ marginTop: 12 }}>
      <div className="row between">
        <Chip tone={ai.decision === 'advance' ? 'ok' : 'bad'}>AI recommends: {ai.decision === 'advance' ? 'move ahead' : 'do not move ahead'}</Chip>
        <Chip tone={changed ? 'warn' : 'agent'}>{changed ? 'Changed by a person' : 'Decided by AI'}</Chip>
      </div>
      <p style={{ fontSize: 14, margin: '10px 0 0', whiteSpace: 'pre-wrap' }}><b>Reasoning: </b>{ai.reasoning}</p>
      {ai.strengths?.length > 0 && <><div className="note" style={{ marginTop: 8 }}>Strengths</div><ul style={{ margin: 0, paddingLeft: 18 }}>{ai.strengths.map((s) => <li key={s}>{s}</li>)}</ul></>}
      {ai.concerns?.length > 0 && <><div className="note" style={{ marginTop: 8 }}>Concerns</div><ul style={{ margin: 0, paddingLeft: 18 }}>{ai.concerns.map((s) => <li key={s}>{s}</li>)}</ul></>}
      <p className="note" style={{ margin: '8px 0 0' }}>You can change the decision below. A decision made with the AI goes for approval either way.</p>
    </div>
  );
}

/**
 * Interview feedback: ratings, notes, the call write-up and Move ahead / Do not move ahead.
 * "Let the AI decide" reads the write-up against the job description and fills in the decision with its reasons.
 * `onBusy(true)` tells the page to lock itself while the AI works.
 */
export function FeedbackForm({ interview, criteria, onDone, onBusy = () => {} }) {
  const run = useRun();
  const [ratings, setRatings] = useState({});
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState(null);
  const [rec, setRec] = useState(interview.ai_decision?.decision || null);
  const [ai, setAi] = useState(interview.ai_decision || null);
  const [thinking, setThinking] = useState(false);
  const [saving, guard] = useBusy();
  const hasWriteup = !!file || !!ai?.transcript;
  const ready = rec && hasWriteup && Object.keys(ratings).length >= Math.min(criteria.length, 3);
  const changed = !!ai && rec && rec !== ai.decision;

  const askAi = async () => {
    setThinking(true); onBusy(true);
    const r = await run(() => api.interviews.aiDecide(interview.id, file));
    setThinking(false); onBusy(false);
    if (r?.aiDecision) { setAi(r.aiDecision); setRec(r.aiDecision.decision); }
  };
  const submit = async () => {
    const r = await guard(() => run(() => api.interviews.scorecard(interview.id, { ratings, notes, recommendation: rec, file }),
      (x) => (x.sentForApproval ? 'Feedback saved. The decision is waiting for approval.' : 'Feedback saved. The candidate was not moved ahead.')));
    if (r) onDone?.();
  };

  const hint = ai ? 'Because the AI was involved, both choices go for approval.' : 'Move ahead goes for approval. Do not move ahead closes the candidate straight away.';
  return (
    <div className="next">
      <AiLock show={thinking} />
      <h4>Add interview feedback</h4>
      <p className="sub" style={{ margin: '0 0 12px' }}>With {interview.interviewer} · {slotLabel(interview.scheduled_at)}</p>
      {criteria.map((k) => (
        <div className="row between" style={{ padding: '6px 0' }} key={k}>
          <span style={{ fontSize: 14 }}>{k}</span>
          <div className="rating" role="group" aria-label={`${k} rating`}>
            {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-pressed={ratings[k] === n} onClick={() => setRatings({ ...ratings, [k]: n })}>{n}</button>)}
          </div>
        </div>
      ))}
      <label className="f" style={{ marginTop: 8 }}>Interviewer note<textarea className="in" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What stood out, concerns, open questions" /></label>
      <label className="f" style={{ marginTop: 8 }}>Call write-up {ai?.transcript ? `(saved: ${ai.transcript.filename})` : '(required)'}
        <input className="in" type="file" accept=".txt,.pdf,.doc,.docx" disabled={saving || thinking} onChange={(e) => { setFile(e.target.files?.[0] || null); }} />
        <span className="note">The transcript of the call, as a TXT, PDF or Word file. It is kept so the person deciding can read it.</span>
      </label>
      <div className="row" style={{ marginTop: 10 }}>
        <button type="button" className="btn" disabled={!hasWriteup || saving || thinking} onClick={askAi}>{ai ? 'Ask the AI again' : 'Let the AI decide'}</button>
        <span className="note">The AI reads the transcript against the job description.</span>
      </div>
      {ai && <AiResult ai={ai} changed={changed} />}
      <div className="row between" style={{ marginTop: 12 }}>
        <div className="seg" role="group" aria-label="Decision">
          <button className="adv" disabled={thinking} aria-pressed={rec === 'advance'} onClick={() => setRec('advance')}>Move ahead</button>
          <button className="rej" disabled={thinking} aria-pressed={rec === 'reject'} onClick={() => setRec('reject')}>Do not move ahead</button>
        </div>
        <button className="btn primary" disabled={!ready || saving || thinking} onClick={submit}>{saving ? 'Saving…' : 'Submit feedback'}</button>
      </div>
      <p className="note" style={{ marginTop: 8 }}>{hint}</p>
    </div>
  );
}
