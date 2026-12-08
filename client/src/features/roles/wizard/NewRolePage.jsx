import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../../api/endpoints';
import { useRole, useRun } from '../../../api/hooks';
import { Icon } from '../../../components/ui/Icon';
import { TEAMS } from '../../../lib/constants';
import { Working } from '../../../components/ui/Working';
import { JdPanel } from '../jd/JdPanel';
import { JdWriting } from '../jd/JdWriting';
import { ProfileSuggestions } from '../discovery/ProfileSuggestions';

const STEPS = [
  { id: 'role', label: 'About the role' },
  { id: 'jd', label: 'Job description', gate: true },
  { id: 'people', label: 'Candidate profiles' },
];
const HEAD = [
  ['Step 1 of 3 · About the role', 'Tell us about the role', 'Just a few short questions. If anything is missing, we ask you instead of guessing.'],
  ['Step 2 of 3 · Job description', 'Review the job description', 'Nothing goes live until you approve it. Edit the wording until it is right.'],
  ['Step 3 of 3 · Candidate profiles', 'People who may fit', 'People found from your approved job description. Nobody is contacted. You can also add the resumes you receive.'],
];

function RoleForm({ onCreated }) {
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    setBusy(true);
    const r = await run(() => api.roles.create({ title: f.title, team: f.team, level: f.level, location: f.location, mustHaves: f.mustHaves }));
    setBusy(false);
    if (r) onCreated(r.role.id);
  };
  return (
    <div className="card">
      <div className="row between"><h2>About the role</h2><span className="chip">5 short questions</span></div>
      <p className="sub">Filled in by the person hiring or the team manager.</p>
      <form className="stack" onSubmit={submit} style={{ marginTop: 20 }} aria-busy={busy}>
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'contents' }}>
        <div className="grid2">
          <label className="f">Job title<input className="in" name="title" required minLength={2} /></label>
          <label className="f">Team<select className="in" name="team" required defaultValue=""><option value="" disabled>Choose a team</option>{TEAMS.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
          <label className="f">Level<select className="in" name="level" defaultValue="Mid">{['Junior', 'Mid', 'Senior', 'Lead'].map((l) => <option key={l}>{l}</option>)}</select></label>
          <label className="f">Location<input className="in" name="location" required placeholder="e.g. Bengaluru · Hybrid" /></label>
        </div>
        <label className="f">Must-haves (separate with commas)<textarea className="in" name="mustHaves" required minLength={2} placeholder="e.g. Running a team, planning and budgeting, clear communication" /></label>
        <div className="row between"><span className="note">Anything missing? We will ask you, never guess.</span><button className="btn primary" type="submit" disabled={busy}><Icon name="spark" /> {busy ? 'Saving…' : 'Create the job description'}</button></div>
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
  const approved = role?.versions.find((v) => v.status === 'approved');
  const maxStep = !roleId ? 0 : approved ? 2 : 1;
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
            <button key={s.id} className={`step ${i === step ? 'cur' : i < step ? 'done' : ''}`} disabled={i > maxStep || (i === 0 && !!roleId)}
              aria-current={i === step ? 'step' : undefined} onClick={() => i > 0 && go(i)}>
              <span className="n">{i < step ? '✓' : i + 1}</span><span className="lab">{s.label}</span>
              {s.gate && <span className="tag" title="You approve this step" aria-label="You approve this step"><Icon name="lock" /></span>}
            </button>
          ))}
        </nav>
        <section id="main" aria-live="polite">
          {step === 0 && <RoleForm onCreated={(id) => nav(`/new-role/${id}?step=1`)} />}
          {roleId && roleQ.isLoading && <div className="card"><Working>Loading…</Working></div>}
          {roleId && roleQ.isError && <div className="card err" role="alert">{roleQ.error.message}</div>}
          {role && step === 1 && (role.versions.length ? <JdPanel role={role} wizard onApproved={() => go(2)} /> : <JdWriting role={role} />)}
          {role && step === 1 && approved && !role.versions.some((v) => v.status === 'pending') && (
            <div className="row" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
              <button className="btn primary" onClick={() => go(2)}>Next: candidate profiles <Icon name="arrow" /></button>
            </div>
          )}
          {role && step === 2 && (
            <>
              <ProfileSuggestions role={role} />
              <div className="card">
                <div className="gate cleared"><div className="t"><div className="lock"><Icon name="check" /></div><div><b>Added to Roles</b><span className="s">The job description is approved. Add resumes to start screening.</span></div></div></div>
                <div className="row" style={{ marginTop: 20, justifyContent: 'flex-end' }}>
                  <button className="btn" onClick={() => nav(`/roles/${role.id}?tab=resumes`)}><Icon name="upload" /> Add resumes</button>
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
