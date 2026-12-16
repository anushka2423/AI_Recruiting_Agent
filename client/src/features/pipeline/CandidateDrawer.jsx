import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { useApplication, useAudit, useRole, useRun, useSettings } from '../../api/hooks';
import { Gate } from '../../components/ui/Gate';
import { Icon } from '../../components/ui/Icon';
import { Chip } from '../../components/ui/Chip';
import { STATE_LABEL, tone } from '../../lib/constants';
import { initials, slotLabel, timeAgo } from '../../lib/format';
import { useBusy } from '../../lib/useBusy';
import { BookInterviewModal } from './BookInterviewModal';
import { ResumeViewer } from './ResumeViewer';

function Box({ title, children }) { return <div className="next"><h4>{title}</h4>{children}</div>; }
const Note = ({ children }) => <p className="sub" style={{ margin: '0 0 12px' }}>{children}</p>;

function FeedbackForm({ interview, criteria, onDone }) {
  const run = useRun();
  const [ratings, setRatings] = useState({});
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState(null);
  const [rec, setRec] = useState(null);
  const [saving, guard] = useBusy();
  const ready = rec && file && Object.keys(ratings).length >= Math.min(criteria.length, 3);
  const submit = async () => {
    const r = await guard(() => run(() => api.interviews.scorecard(interview.id, { ratings, notes, recommendation: rec, file }), 'Feedback saved.'));
    if (r) onDone();
  };
  return (
    <Box title="Add interview feedback">
      <Note>With {interview.interviewer} · {slotLabel(interview.scheduled_at)}</Note>
      {criteria.map((k) => (
        <div className="row between" style={{ padding: '6px 0' }} key={k}>
          <span style={{ fontSize: 14 }}>{k}</span>
          <div className="rating" role="group" aria-label={`${k} rating`}>
            {[1, 2, 3, 4, 5].map((n) => <button type="button" key={n} aria-pressed={ratings[k] === n} onClick={() => setRatings({ ...ratings, [k]: n })}>{n}</button>)}
          </div>
        </div>
      ))}
      <label className="f" style={{ marginTop: 8 }}>Interviewer note<textarea className="in" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What stood out, concerns, open questions" /></label>
      <label className="f" style={{ marginTop: 8 }}>Call write-up (required)
        <input className="in" type="file" accept=".txt,.pdf,.doc,.docx" required disabled={saving} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <span className="note">The write-up or transcript of the call, as a TXT, PDF or Word file. It is kept so the person deciding can read it.</span>
      </label>
      <div className="row between" style={{ marginTop: 12 }}>
        <div className="seg" role="group" aria-label="Recommendation">
          <button className="adv" aria-pressed={rec === 'advance'} onClick={() => setRec('advance')}>Move ahead</button>
          <button className="rej" aria-pressed={rec === 'reject'} onClick={() => setRec('reject')}>Do not move ahead</button>
        </div>
        <button className="btn primary" disabled={!ready || saving} onClick={submit}>{saving ? 'Saving…' : 'Save feedback'}</button>
      </div>
    </Box>
  );
}

function NextPanel({ app, criteria, paused, onBook, onClose }) {
  const run = useRun();
  const [busy, guard] = useBusy();
  // Every action: buttons are disabled while it runs, and the drawer closes once it succeeds.
  const act = async (fn) => { if (await guard(fn)) onClose(); };
  const id = app.id;
  const name = app.candidate.full_name;
  const decline = (msg) => act(() => run(() => api.applications.decline(id), msg || `${name} declined. The email draft is waiting in Approvals.`));
  const move = (to, msg) => act(() => run(() => api.applications.move(id, to), msg));
  const interview = (round) => [...(app.interviews || [])].filter((i) => i.round === round).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))[0];

  switch (app.state) {
    case 'applied':
    case 'screened_out':
      return <Box title="Your next step"><Note>Read the resume, then decide.</Note>
        <div className="row"><button className="btn accent" disabled={busy} onClick={() => move('shortlisted', `${name} shortlisted.`)}>{busy ? 'Working…' : 'Shortlist'}</button><button className="btn danger" disabled={busy} onClick={() => decline()}>Decline</button></div></Box>;
    case 'shortlisted':
      return <Box title="Your next step"><Note>Schedule the first interview.</Note>
        <div className="row"><button className="btn accent" disabled={paused} onClick={() => onBook(1)}><Icon name="cal" /> Schedule first interview</button><button className="btn danger" disabled={busy} onClick={() => decline()}>Decline</button></div></Box>;
    case 'round1_scheduled': {
      const iv = interview(1);
      return iv ? <FeedbackForm interview={iv} criteria={criteria} onDone={onClose} /> : null;
    }
    case 'round1_done': {
      const sc = interview(1)?.scorecard;
      const adv = sc?.recommendation === 'advance';
      const vals = Object.values(sc?.ratings || {});
      const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '–';
      return (
        <Box title="Interviewer's recommendation">
          <div className="row between"><Chip tone={adv ? 'ok' : 'bad'}>{adv ? 'Recommends: move ahead' : 'Recommends: do not move ahead'}</Chip><span className="note">Feedback average {avg}/5</span></div>
          {sc?.notes && <p style={{ fontSize: 14 }}>“{sc.notes}”</p>}
          {sc?.transcript && <p style={{ fontSize: 14 }}><button className="btn sm" onClick={async () => { const r = await run(() => api.interviews.transcriptUrl(interview(1).id)); if (r) window.open(r.url, '_blank', 'noopener'); }}><Icon name="upload" /> Read the call write-up</button> <span className="note">{sc.transcript.filename}</span></p>}
          <Gate title="Needs your decision" sub={adv ? 'Approving moves them to the next step.' : 'Declining creates an email draft for your approval.'}>
            {adv
              ? <><button className="btn" disabled={busy} onClick={() => decline()}>Decline instead</button><button className="btn accent" disabled={paused || busy} onClick={() => move('advanced', `${name} moved ahead.`)}>Approve: move ahead</button></>
              : <><button className="btn" disabled={paused || busy} onClick={() => move('advanced', `${name} moved ahead.`)}>Move ahead instead</button><button className="btn accent" disabled={busy} onClick={() => decline()}>Decline</button></>}
          </Gate>
        </Box>
      );
    }
    case 'advanced':
      return <Box title="Your next step"><Note>Schedule the second interview.</Note>
        <button className="btn accent" disabled={paused} onClick={() => onBook(2)}><Icon name="cal" /> Schedule second interview</button></Box>;
    case 'round2_scheduled': {
      const iv = interview(2);
      return <Box title="Your decision">{iv && <Note>Second interview with {iv.interviewer} · {slotLabel(iv.scheduled_at)}.</Note>}
        <div className="row"><button className="btn" disabled={busy} onClick={() => guard(() => run(() => api.applications.hold(id)))}>{app.on_hold ? 'Remove hold' : 'Hold'}</button><button className="btn danger" disabled={busy} onClick={() => decline()}>Decline</button><button className="btn accent" disabled={paused || busy} onClick={() => move('handed_to_humans', 'Passed to you to make an offer.')}>Move to offer stage</button></div>
        {app.on_hold && <p className="note" style={{ marginTop: 8 }}>On hold</p>}</Box>;
    }
    case 'handed_to_humans':
      return <Gate ok title="With you to make an offer" sub="Offers are always made by people." />;
    case 'rejected':
      return <Box title="Closed"><Note>The decline email is a draft. It is not sent from this app yet.</Note>
        <button className="btn" disabled={busy} onClick={() => act(() => run(() => api.applications.reopen(id), `${name} is back in the process.`))}>Reopen this candidate</button></Box>;
    default: return null;
  }
}

function Details({ app }) {
  const run = useRun();
  const c = app.candidate;
  const [email, setEmail] = useState(c.email || '');
  const [phone, setPhone] = useState(c.phone || '');
  useEffect(() => { setEmail(c.email || ''); setPhone(c.phone || ''); }, [c.email, c.phone]);
  const dirty = email !== (c.email || '') || phone !== (c.phone || '');
  const [reading, setReading] = useState(() => !(c.email && c.phone) && !!app.resume_path);
  const tried = useRef('');
  // Older candidates have no details yet: look in the resume once when the drawer opens, and fill only the empty fields.
  useEffect(() => {
    if (c.email && c.phone || !app.resume_path || tried.current === app.id) return;
    tried.current = app.id;
    setReading(true);
    run(() => api.applications.fillContact(app.id)).finally(() => setReading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app.id]);
  const save = () => run(() => api.applications.updateCandidate(app.id, { email: email || null, phone: phone || null }), 'Details saved.');
  return (
    <div className="box" style={{ marginTop: 12 }}>
      <h4>Contact details</h4>
      <p className="note" style={{ margin: '0 0 8px' }}>{reading ? 'Reading the resume…' : 'Read from the resume when it has them. You can edit them.'}</p>
      <div className="grid2">
        <label className="f">Email<input className="in" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={reading} /></label>
        <label className="f">Phone<input className="in" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={reading} /></label>
      </div>
      {<button className="btn sm" style={{ marginTop: 10 }} disabled={!dirty || reading} onClick={save}>Save details</button>}
    </div>
  );
}

export function CandidateDrawer({ applicationId, onClose }) {
  const q = useApplication(applicationId);
  const app = q.data;
  const role = useRole(app?.role_id);
  const events = useAudit({ entityId: applicationId, limit: 50 });
  const paused = useSettings().data?.paused;
  const [book, setBook] = useState(null);
  const [viewing, setViewing] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const criteria = useMemo(() => {
    const v = role.data?.versions?.find((x) => x.status === 'approved') || role.data?.versions?.[0];
    return (v?.criteria || []).filter((c) => !c.is_knockout).sort((a, b) => a.position - b.position).map((c) => c.name).slice(0, 5);
  }, [role.data]);

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" aria-label="Candidate detail">
        <button className="btn sm x" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
        {!app ? <div className="work"><span className="spin" />Loading…</div> : (
          <>
            <div className="row" style={{ marginTop: 8 }}>
              <span className="av" style={{ width: 56, height: 56, fontSize: 18 }}>{initials(app.candidate.full_name)}</span>
              <div><h2 style={{ fontSize: 22, letterSpacing: '-.02em' }}>{app.candidate.full_name}</h2><div className="sub" style={{ margin: 0 }}>{app.role.title} · via {app.candidate.source_channel}</div></div>
            </div>
            <div className="row" style={{ margin: '16px 0' }}>
              <Chip tone={tone(app.state)}>{STATE_LABEL[app.state]}</Chip>
              {app.on_hold && <Chip tone="warn">On hold</Chip>}
              {app.resume_path && <button className="btn sm" type="button" onClick={() => setViewing(true)}><Icon name="file" /> View resume</button>}
            </div>
            <NextPanel app={app} criteria={criteria} paused={paused} onBook={setBook} onClose={onClose} />
            <Details app={app} />
            {(app.answers?.length > 0 || app.cover_note) && (
              <div className="box" style={{ marginTop: 12 }}>
                <h4>What they told us when applying</h4>
                {(app.answers || []).map((a) => <div key={a.id} style={{ marginTop: 10 }}><div className="note">{a.prompt}</div><div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{a.answer}</div></div>)}
                {app.cover_note && <div style={{ marginTop: 10 }}><div className="note">Their note</div><div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{app.cover_note}</div></div>}
              </div>
            )}
            <div className="box" style={{ marginTop: 12 }}>
              <h4>Progress so far</h4>
              <ul className="timeline" style={{ marginTop: 8 }}>
                {(events.data || []).map((e) => <li key={e.id}><b>{e.action}</b><small>{e.reason} · {timeAgo(e.created_at)}</small></li>)}
                {events.data && !events.data.length && <li><small>Nothing recorded yet.</small></li>}
              </ul>
            </div>
            <p className="note" style={{ marginTop: 12 }}>People make every decision. The candidate can ask for a person to review.</p>
            {book && <BookInterviewModal application={app} round={book} onClose={() => setBook(null)} onBooked={onClose} />}
            {viewing && <ResumeViewer application={app} onClose={() => setViewing(false)} />}
          </>
        )}
      </aside>
    </>
  );
}
