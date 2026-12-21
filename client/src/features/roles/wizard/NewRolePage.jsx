import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../../api/endpoints';
import { useDesignationNames, useInterviewers, useRole, useRun } from '../../../api/hooks';
import { TEAMS as BRANCHES } from '../../../lib/constants';
import { Icon } from '../../../components/ui/Icon';
import { Working } from '../../../components/ui/Working';
import { JdChoice } from '../jd/JdChoice';
import { JdPanel } from '../jd/JdPanel';
import { JdWriting } from '../jd/JdWriting';
import { QuestionsEditor } from '../questions/QuestionsEditor';
import { SharePanel } from '../share/SharePanel';

const STEPS = [
  { id: 'role', label: 'About the role' },
  { id: 'jd', label: 'Job description', gate: true },
  { id: 'questions', label: 'Applicant questions' },
  { id: 'share', label: 'Apply link and LinkedIn' },
];
const HEAD = [
  ['Step 1 of 4 · About the role', 'Tell us about the role', 'A few short questions. If anything is missing, we ask you instead of guessing.'],
  ['Step 2 of 4 · Job description', 'Create the job description', 'Write it with the assistant or upload your own. Nothing goes live until you approve it.'],
  ['Step 3 of 4 · Applicant questions', 'What should applicants answer?', 'These appear on the apply page. Suggested for this role; change them as you like.'],
  ['Step 4 of 4 · Apply link and LinkedIn', 'Share the job', 'The apply page is live. Post the job on LinkedIn and share the link anywhere.'],
];

const splitList = (text) => text.split(',').map((s) => s.trim()).filter(Boolean);

function RoleForm({ onCreated }) {
  const run = useRun();
  const [f, setF] = useState({ title: '', branch: '', experienceMin: '', experienceMax: '', location: '', mustHaves: '', interviewer1Id: '', interviewer2Id: '' });
  const [same, setSame] = useState(false); // one person takes both interviews
  const designations = useDesignationNames().data || [];
  const people = useInterviewers().data || [];
  const isNew = f.title.trim().length >= 2 && !designations.some((d) => d.name.toLowerCase() === f.title.trim().toLowerCase());
  const [busy, setBusy] = useState(false);
  const [hints, setHints] = useState(null); // { suggestions, unavailable }
  const [suggesting, setSuggesting] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const have = new Set(splitList(f.mustHaves).map((s) => s.toLowerCase()));

  const suggest = async () => {
    setSuggesting(true);
    const r = await run(() => api.roles.suggestMustHaves({
      title: f.title, branch: f.branch || undefined, experienceMin: Number(f.experienceMin) || 0, experienceMax: Number(f.experienceMax) || Number(f.experienceMin) || 0,
    }));
    setSuggesting(false);
    if (r) setHints(r);
  };
  const pickFirst = (e) => setF((x) => ({ ...x, interviewer1Id: e.target.value, ...(same ? { interviewer2Id: e.target.value } : {}) }));
  const toggleSame = (e) => { setSame(e.target.checked); if (e.target.checked) setF((x) => ({ ...x, interviewer2Id: x.interviewer1Id })); };
  const toggle = (s) => setF((x) => {
    const list = splitList(x.mustHaves);
    const next = list.some((t) => t.toLowerCase() === s.toLowerCase()) ? list.filter((t) => t.toLowerCase() !== s.toLowerCase()) : [...list, s];
    return { ...x, mustHaves: next.join(', ') };
  });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const r = await run(() => api.roles.create({ ...f, experienceMin: Number(f.experienceMin), experienceMax: Number(f.experienceMax) }));
    setBusy(false);
    if (r) onCreated(r.role.id);
  };

  return (
    <div className="card">
      <div className="row between"><h2>About the role</h2><span className="chip">A few short questions</span></div>
      <p className="sub">Filled in by the person hiring or the team manager.</p>
      <form className="stack" onSubmit={submit} style={{ marginTop: 20 }} aria-busy={busy}>
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 16 }}>
          <div className="grid2">
            <label className="f">Job role (designation)
              <input className="in" required minLength={2} maxLength={120} list="designation-list" placeholder="Pick one or type a new designation" value={f.title} onChange={set('title')} />
              <datalist id="designation-list">{designations.map((d) => <option key={d.id} value={d.name} />)}</datalist>
              {isNew && <span className="note">New designation. It will be added to the list when you save.</span>}
            </label>
            <label className="f">Company branch
              <select className="in" required value={f.branch} onChange={set('branch')}>
                <option value="" disabled>Choose a branch</option>
                {BRANCHES.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </label>
          </div>
          <div className="grid2">
            <label className="f">Experience from (years)<input className="in" type="number" required min={0} max={40} placeholder="e.g. 2" value={f.experienceMin} onChange={set('experienceMin')} /></label>
            <label className="f">Experience up to (years)<input className="in" type="number" required min={f.experienceMin || 0} max={40} placeholder="e.g. 5" value={f.experienceMax} onChange={set('experienceMax')} /></label>
          </div>
          <label className="f">Location<input className="in" required maxLength={120} placeholder="e.g. Gurugram · Hybrid" value={f.location} onChange={set('location')} /></label>
          <div className="f">
            <label htmlFor="musthaves">Must-haves (separate with commas)</label>
            <textarea id="musthaves" className="in" required minLength={2} placeholder="e.g. Node.js, PostgreSQL, clear communication" value={f.mustHaves} onChange={set('mustHaves')} />
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className="btn sm" disabled={suggesting || f.title.trim().length < 2} onClick={suggest} title={f.title.trim().length < 2 ? 'Enter the job role first' : ''}>
                <Icon name="spark" /> {suggesting ? 'Thinking…' : hints ? 'Suggest again' : 'Suggest must-haves'}
              </button>
              {f.title.trim().length < 2 && <span className="note">Enter the job role first.</span>}
            </div>
            {hints?.unavailable && <p className="note" role="status">{hints.unavailable}</p>}
            {hints?.suggestions?.length > 0 && (
              <div className="row" style={{ marginTop: 10, gap: 8 }} role="group" aria-label="Suggested must-haves">
                {hints.suggestions.map((s) => (
                  <button key={s} type="button" className={`chip ${have.has(s.toLowerCase()) ? 'ok' : ''}`} style={{ cursor: 'pointer' }} aria-pressed={have.has(s.toLowerCase())} onClick={() => toggle(s)}>
                    {have.has(s.toLowerCase()) ? '✓ ' : '+ '}{s}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid2">
            <label className="f">First interview taken by
              <select className="in" required value={f.interviewer1Id} onChange={pickFirst}>
                <option value="" disabled>Choose an interviewer</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.designation ? ` · ${p.designation}` : ''}</option>)}
              </select>
            </label>
            <label className="f">Second interview taken by
              <select className="in" required disabled={same} value={f.interviewer2Id} onChange={set('interviewer2Id')}>
                <option value="" disabled>Choose an interviewer</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.designation ? ` · ${p.designation}` : ''}</option>)}
              </select>
            </label>
          </div>
          <label className="chk"><input type="checkbox" checked={same} onChange={toggleSame} /> The same person takes both interviews</label>
          {!people.length && <p className="note">No one is set up as an interviewer yet. An admin can add this on the Team page.</p>}
          <div className="row between"><span className="note">Anything missing? We will ask you, never guess.</span><button className="btn primary" type="submit" disabled={busy}><Icon name="arrow" /> {busy ? 'Saving…' : 'Save and continue'}</button></div>
        </fieldset>
      </form>
    </div>
  );
}

export function NewRolePage() {
  const { roleId } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const roleQ = useRole(roleId);
  const role = roleQ.data;
  const [writing, setWriting] = useState(false);
  const approved = role?.versions.find((v) => v.status === 'approved');
  const maxStep = !roleId ? 0 : approved ? 3 : 1;
  const step = roleId ? Math.min(Math.max(Number(sp.get('step') || 1), 1), maxStep || 1) : 0;
  const go = (i) => { setSp({ step: String(i) }, { replace: true }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const h = HEAD[step];

  return (
    <>
      <div className="flowtop"><Link className="btn sm" to="/roles"><Icon name="back" /> All roles</Link></div>
      <div className="overline">{h[0]}</div><div className="bar" /><h1>{h[1]}</h1><p className="lede">{h[2]}</p>
      <div className="layout">
        <nav className="rail" aria-label="New role steps">
          <div className="stage-h">New role</div>
          {STEPS.map((s, i) => (
            <button key={s.id} className={`step ${i === step ? 'cur' : i < step ? 'done' : ''}`} disabled={i > maxStep || i === 0 || i === step}
              aria-current={i === step ? 'step' : undefined} onClick={() => go(i)}>
              <span className="n">{i < step ? '✓' : i + 1}</span><span className="lab">{s.label}</span>
              {s.gate && <span className="tag" title="You approve this step" aria-label="You approve this step"><Icon name="lock" /></span>}
            </button>
          ))}
        </nav>
        <section id="main" aria-live="polite">
          {step === 0 && <RoleForm onCreated={(id) => nav(`/new-role/${id}?step=1`)} />}
          {roleId && roleQ.isLoading && <div className="card"><Working>Loading…</Working></div>}
          {roleId && roleQ.isError && <div className="card err" role="alert">{roleQ.error.message}</div>}

          {role && step === 1 && (role.versions.length
            ? <JdPanel role={role} wizard onApproved={() => go(2)} />
            : writing ? <JdWriting role={role} /> : <JdChoice role={role} onWrite={() => setWriting(true)} />)}
          {role && step === 1 && approved && !role.versions.some((v) => v.status === 'pending') && (
            <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
              <button className="btn primary" onClick={() => go(2)}>Next: applicant questions <Icon name="arrow" /></button>
            </div>
          )}

          {role && step === 2 && (
            <QuestionsEditor key={role.id} role={role} saveLabel="Save and continue" onSaved={() => go(3)} />
          )}
          {role && step === 2 && (
            <div className="row" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => go(3)}>Skip for now</button>
            </div>
          )}

          {role && step === 3 && (
            <>
              <SharePanel role={role} version={approved} />
              <div className="card">
                <div className="gate cleared"><div className="t"><div className="lock"><Icon name="check" /></div><div><b>Added to Roles</b><span className="s">The role is live. Applications arrive under Candidates.</span></div></div></div>
                <div className="row" style={{ marginTop: 20, justifyContent: 'flex-end' }}>
                  <button className="btn primary" onClick={() => nav(`/roles/${role.id}`)}>Open the role <Icon name="arrow" /></button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
