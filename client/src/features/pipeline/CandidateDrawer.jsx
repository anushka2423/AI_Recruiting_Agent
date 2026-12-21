import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { useApplication, useApprovals, useAudit, useRole, useRun, useSettings } from '../../api/hooks';
import { Gate } from '../../components/ui/Gate';
import { Icon } from '../../components/ui/Icon';
import { Chip } from '../../components/ui/Chip';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { ApprovalRow } from '../approvals/ApprovalRow';
import { STATE_LABEL, tone } from '../../lib/constants';
import { initials, slotLabel, timeAgo } from '../../lib/format';
import { useBusy } from '../../lib/useBusy';
import { latestInterview, slotLinkOf } from '../../lib/interviews';
import { DecisionSummary } from '../interviews/DecisionSummary';
import { FeedbackForm } from '../interviews/FeedbackForm';
import { BookInterviewModal } from './BookInterviewModal';
import { ResumeViewer } from './ResumeViewer';

function Box({ title, children }) { return <div className="next"><h4>{title}</h4>{children}</div>; }
const Note = ({ children }) => <p className="sub" style={{ margin: '0 0 12px' }}>{children}</p>;

/** What the shortlisting agent found: each must-have with the words from the resume, and the score. */
function Screening({ app }) {
  const sc = app.screening;
  if (!sc) return null;
  if (sc.status === 'unreadable') return <div className="box" style={{ marginTop: 12 }}><h4>Shortlisting agent</h4><p className="sub" style={{ margin: 0 }}>The resume text could not be read (it may be a scan). A person needs to read it.</p></div>;
  return (
    <div className="box" style={{ marginTop: 12 }}>
      <div className="row between"><h4 style={{ margin: 0 }}>Shortlisting agent</h4><Chip tone={sc.eligible ? 'ok' : 'warn'}>{sc.eligible ? `Eligible · score ${sc.score}` : 'Not eligible'}</Chip></div>
      {sc.summary && <p className="sub" style={{ margin: '8px 0' }}>{sc.summary}</p>}
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {(sc.checks || []).map((c) => (
          <li key={c.requirement} style={{ marginBottom: 6 }}>
            <b>{c.met ? '✓' : '✗'} {c.requirement}</b>
            {c.met ? <div className="note">“{c.evidence}”</div> : <div className="note">Not shown in the resume</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What is happening with a booked interview before feedback: waiting for the interviewer, then for the candidate. */
function Arranging({ iv, onBusy }) {
  const run = useRun();
  if (iv.status === 'awaiting_interviewer') {
    return <Box title="Waiting for the interviewer"><Note>{iv.interviewer} needs to approve the times that were proposed automatically. The candidate is sent them once approved.</Note>
      <ul style={{ margin: 0, paddingLeft: 18 }}>{iv.proposed_slots.map((t) => <li key={t}>{new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</li>)}</ul></Box>;
  }
  if (iv.status === 'awaiting_candidate') {
    const link = slotLinkOf(iv.slot_token);
    return <Box title="Waiting for the candidate"><Note>{iv.interviewer} approved the times and the candidate was sent them. If the email did not go out, share this link yourself.</Note>
      <div className="row"><input className="in" readOnly value={link} style={{ marginTop: 0 }} onFocus={(e) => e.target.select()} /><button className="btn sm" onClick={() => run(async () => navigator.clipboard?.writeText(link), 'Link copied.')}>Copy</button></div></Box>;
  }
  return null;
}

function NextPanel({ app, criteria, paused, onBook, onClose }) {
  const run = useRun();
  const [busy, guard] = useBusy();
  // Every action: buttons are disabled while it runs, and the drawer closes once it succeeds.
  const act = async (fn) => { if (await guard(fn)) onClose(); };
  const id = app.id;
  const name = app.candidate.full_name;
  const decline = (msg) => act(() => run(() => api.applications.decline(id), msg || ((r) => (r?.mail?.sent ? `${name} declined and the decline email was sent.` : { error: `${name} was declined, but the email was not sent: ${r?.mail?.reason || 'unknown reason'}` }))));
  const move = (to, msg) => act(() => run(() => api.applications.move(id, to), msg));
  const interview = (round) => latestInterview(app, round);

  switch (app.state) {
    case 'screened_out':
      return <Box title="Your next step"><Note>The agent found a must-have missing. If you disagree after reading the resume, move them back to Applied. You can also decline.</Note>
        <div className="row"><button className="btn accent" disabled={busy} onClick={() => move('applied', `${name} moved back to Applied.`)}>{busy ? 'Working…' : 'Move back to Applied'}</button><button className="btn danger" disabled={busy} onClick={() => decline()}>Decline</button></div></Box>;
    case 'applied':
      return <Box title="Your next step"><Note>Read the resume, then decide.</Note>
        <div className="row"><button className="btn accent" disabled={busy} onClick={() => move('shortlisted', `${name} shortlisted.`)}>{busy ? 'Working…' : 'Shortlist'}</button><button className="btn danger" disabled={busy} onClick={() => decline()}>Decline</button></div></Box>;
    case 'shortlisted':
      return <Box title="Your next step"><Note>Schedule the first interview.</Note>
        <div className="row"><button className="btn accent" disabled={paused} onClick={() => onBook(1)}><Icon name="cal" /> Schedule first interview</button><button className="btn danger" disabled={busy} onClick={() => decline()}>Decline</button></div></Box>;
    case 'round1_scheduled': {
      const iv = interview(1);
      if (!iv) return null;
      return iv.status === 'scheduled' ? <FeedbackForm interview={iv} criteria={criteria} onDone={onClose} /> : <Arranging iv={iv} />;
    }
    case 'round1_done': {
      const iv1 = interview(1);
      const sc = iv1?.scorecard;
      const waiting = iv1?.decision_status === 'submitted'; // a decision is already waiting in Approvals
      const adv = sc?.recommendation === 'advance';
      const vals = Object.values(sc?.ratings || {});
      const avg = vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : '–';
      return (
        <Box title="Interviewer's recommendation">
          <div className="row between"><Chip tone={adv ? 'ok' : 'bad'}>{adv ? 'Recommends: move ahead' : 'Recommends: do not move ahead'}</Chip><span className="note">Feedback average {avg}/5</span></div>
          {sc?.notes && <p style={{ fontSize: 14 }}>“{sc.notes}”</p>}
          {sc?.transcript && <p style={{ fontSize: 14 }}><button className="btn sm" onClick={async () => { const r = await run(() => api.interviews.transcriptUrl(interview(1).id)); if (r) window.open(r.url, '_blank', 'noopener'); }}><Icon name="upload" /> Read the call write-up</button> <span className="note">{sc.transcript.filename}</span></p>}
          <DecisionSummary interview={iv1} />
          {waiting ? <p className="note">This decision is waiting for approval. Approve it in the box above.</p> : (
          <Gate title="Needs your decision" sub={adv ? 'Approving moves them to the next step.' : 'Declining sends the decline email straight away.'}>
            {adv
              ? <><button className="btn" disabled={busy} onClick={() => decline()}>Decline instead</button><button className="btn accent" disabled={paused || busy} onClick={() => onBook('advance2')}>Approve and book second interview</button></>
              : <><button className="btn" disabled={paused || busy} onClick={() => move('advanced', `${name} moved ahead.`)}>Move ahead instead</button><button className="btn accent" disabled={busy} onClick={() => decline()}>Decline</button></>}
          </Gate>)}
        </Box>
      );
    }
    case 'advanced':
      return <Box title="Your next step"><Note>Schedule the second interview.</Note>
        <button className="btn accent" disabled={paused} onClick={() => onBook(2)}><Icon name="cal" /> Schedule second interview</button></Box>;
    case 'round2_scheduled': {
      const iv = interview(2);
      if (iv && iv.status !== 'completed' && iv.status !== 'scheduled') return <Arranging iv={iv} />;
      if (iv?.status === 'scheduled') return <FeedbackForm interview={iv} criteria={criteria} onDone={onClose} />;
      return <Box title="Your decision">{iv && <Note>Second interview with {iv.interviewer} · {slotLabel(iv.scheduled_at)}.</Note>}
        {iv?.status === 'completed' && <DecisionSummary interview={iv} />}
        <div className="row"><button className="btn" disabled={busy} onClick={() => guard(() => run(() => api.applications.hold(id)))}>{app.on_hold ? 'Remove hold' : 'Hold'}</button><button className="btn danger" disabled={busy} onClick={() => decline()}>Decline</button>{iv?.decision_status !== 'submitted' && <button className="btn accent" disabled={paused || busy} onClick={() => move('handed_to_humans', 'Passed to you to make an offer.')}>Move to offer stage</button>}</div>
        {app.on_hold && <p className="note" style={{ marginTop: 8 }}>On hold</p>}</Box>;
    }
    case 'handed_to_humans':
      return <Gate ok title="With you to make an offer" sub="Offers are always made by people." />;
    case 'rejected':
      return <Box title="Closed"><Note>The decline email was sent when this candidate was declined.</Note>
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
      <div className="stack" style={{ gap: 0 }}>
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
  const toast = useToast();
  const [book, setBook] = useState(null);
  const [viewing, setViewing] = useState(false);
  const { restricted } = useAuth();
  // Anything waiting for approval about this candidate can be approved right here.
  const waitingFor = useApprovals(!restricted);
  const pendingHere = (waitingFor.data || []).filter((x) => x.application?.id === applicationId);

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
            {pendingHere.length > 0 && (
              <div className="box" style={{ marginTop: 0, borderColor: 'var(--accent-line)' }}>
                <h4>Waiting for your approval</h4>
                {pendingHere.map((x) => <ApprovalRow key={x.id} approval={x} inDrawer />)}
              </div>
            )}
            <NextPanel app={app} criteria={criteria} paused={paused} onBook={setBook} onClose={onClose} />
            <Screening app={app} />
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
            {book === 'advance2'
              ? <BookInterviewModal application={app} round={2} onClose={() => setBook(null)} onBooked={onClose} submitLabel="Approve and send for interviewer approval"
                intro="Choose who will take the second interview. Approving moves the candidate ahead. Free times are picked automatically, the interviewer approves them first, then the candidate is sent the times to choose from."
                beforeSubmit={async () => { try { await api.applications.move(app.id, 'advanced', 'Approved to move ahead'); return true; } catch (err) { toast(err.message || 'Could not move ahead.'); return false; } }} />
              : book && <BookInterviewModal application={app} round={book} onClose={() => setBook(null)} onBooked={onClose} />}
            {viewing && <ResumeViewer application={app} onClose={() => setViewing(false)} />}
          </>
        )}
      </aside>
    </>
  );
}
