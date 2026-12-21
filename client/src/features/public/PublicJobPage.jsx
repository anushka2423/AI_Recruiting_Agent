import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/endpoints';
import { Working } from '../../components/ui/Working';
import { useToast } from '../../components/ui/Toast';

const List = ({ title, items }) => (items?.length ? (
  <section className="pub-sec"><h3>{title}</h3><ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul></section>
) : null);

/** One question of the role's form: the control depends on the kind of answer. */
function Question({ q, value, onChange, disabled, error }) {
  const id = `q-${q.id}`;
  const label = <span>{q.prompt}{!q.required && <span className="note"> (optional)</span>}</span>;
  let control;
  if (q.kind === 'long') control = <textarea id={id} className="in" rows={4} maxLength={2000} required={q.required} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />;
  else if (q.kind === 'date') control = <input id={id} className="in" type="date" required={q.required} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />;
  else if (q.kind === 'yes_no') {
    const options = ['Yes', 'No'];
    control = (
      <div className="row" role="radiogroup" aria-labelledby={`${id}-l`} style={{ marginTop: 8, gap: 16 }}>
        {options.map((o) => (
          <label key={o} className="row" style={{ gap: 6 }}><input type="radio" name={id} value={o} required={q.required} disabled={disabled} checked={value === o} onChange={() => onChange(o)} /> {o}</label>
        ))}
      </div>
    );
  } else control = <input id={id} className="in" maxLength={300} required={q.required} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} />;
  return (
    <div className="f">
      <label id={`${id}-l`} htmlFor={q.kind === 'yes_no' ? undefined : id}>{label}</label>
      {control}
      {error && <span className="note" style={{ color: 'var(--bad)' }}>{error}</span>}
    </div>
  );
}

function ApplyForm({ job, onDone }) {
  const toast = useToast();
  const [sp] = useSearchParams();
  const source = sp.get('utm_source') === 'linkedin' ? 'linkedin' : undefined;
  const [answers, setAnswers] = useState({});
  const [f, setF] = useState({ fullName: '', email: '', phone: '', coverNote: '', consent: false, website: '' });
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const setPhone = (e) => setF((x) => ({ ...x, phone: e.target.value.replace(/\D/g, '').slice(0, 15) }));
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!file) { setError('Please attach your resume.'); toast.error('Please attach your resume.'); return; }
    setBusy(true); setError(''); setFieldErrors({});
    try {
      await api.publicJobs.apply(job.id, { ...f, answers, source, file });
      setDone(true);
      onDone?.();
      toast.success('Application sent. Thank you!');
    } catch (err) {
      setError(err.message);
      setFieldErrors(err.details || {});
      toast.error(Object.keys(err.details || {}).length ? 'Please check the highlighted answers and try again.' : err);
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="card" role="status" id="apply">
        <h2>Congratulations and thank you, {f.fullName.split(' ')[0]}.</h2>
        <p className="sub">Your application for {job.title} has been received. A person on our team will read it and get back to you.</p>
      </div>
    );
  }
  const fe = (k) => fieldErrors[k]?.[0] && <span className="note" style={{ color: 'var(--bad)' }}>{fieldErrors[k][0]}</span>;
  return (
    <form className="card stack" onSubmit={submit} id="apply">
      <h2>Apply for this job</h2>
      {error && <div className="err card flat" role="alert">{error}</div>}
      <div className="grid2">
        <label className="f">Full name<input className="in" required minLength={2} maxLength={120} disabled={busy} autoComplete="name" value={f.fullName} onChange={set('fullName')} />{fe('fullName')}</label>
        <label className="f">Email<input className="in" type="email" required disabled={busy} autoComplete="email" value={f.email} onChange={set('email')} />{fe('email')}</label>
      </div>
      <label className="f">Phone<input className="in" type="tel" inputMode="numeric" pattern="[0-9]{7,15}" title="Numbers only, 7 to 15 digits" required minLength={7} maxLength={15} disabled={busy} autoComplete="tel" value={f.phone} onChange={setPhone} /></label>
      <label className="f">Resume (PDF or Word, up to 5 MB)
        <input className="in" type="file" required accept=".pdf,.doc,.docx" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] || null)} />
      </label>
      {job.questions?.length > 0 && (
        <div className="stack">
          <div className="hr" />
          <h3>Help Us Understand You Better</h3>
          {job.questions.map((q) => (
            <Question key={q.id} q={q} value={answers[q.id] || ''} disabled={busy} error={fieldErrors.answers?.[q.id]?.[0]}
              onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
          ))}
          <div className="hr" />
        </div>
      )}
      <label className="f">Anything you would like us to know (optional)<textarea className="in" rows={4} maxLength={2000} disabled={busy} value={f.coverNote} onChange={set('coverNote')} /></label>
      {/* Hidden from people; bots tend to fill it in. */}
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={f.website} onChange={set('website')} />
      <label className="row" style={{ gap: 10, alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <input type="checkbox" style={{ marginTop: 4 }} checked={f.consent} disabled={busy} onChange={set('consent')} />
        <span className="note" style={{ fontSize: 13 }}>I agree that {job.company || 'the company'} may store my details and resume to review my application for this job. People, not software, make every hiring decision.</span>
      </label>
      {fe('consent')}
      <button className="btn accent" disabled={busy || !f.consent}>{busy ? 'Sending…' : 'Submit application'}</button>
    </form>
  );
}

/** The page anyone can open from a role's link: the job description and an apply form. No sign-in. */
export function PublicJobPage() {
  const { roleId } = useParams();
  const key = `applied:${roleId}`;
  const [submitted, setSubmitted] = useState(false); // applied just now: the form shows its own thank-you card
  const [applied] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  const markApplied = () => { try { localStorage.setItem(key, '1'); } catch { /* private mode */ } setSubmitted(true); };
  const q = useQuery({ queryKey: ['public-job', roleId], queryFn: () => api.publicJobs.get(roleId).then((r) => r.job), retry: false });

  return (
    <div className="pub">
      <header className="pub-head"><span className="brand">{q.data?.company || 'Careers'}</span></header>
      <main className="pub-main">
        {q.isLoading && <Working>Loading…</Working>}
        {q.isError && (
          <div className="card" role="alert">
            <h2>{q.error.status === 404 ? 'This job is not open' : 'Something went wrong'}</h2>
            <p className="sub">{q.error.status === 404 ? 'It may have been filled or closed. Thank you for your interest.' : q.error.message}</p>
          </div>
        )}
        {q.data && (() => {
          const job = q.data;
          const d = job.description;
          return (
            <>
              <div className="overline">{[job.branch, job.location, job.experience].filter(Boolean).join(' · ')}</div>
              <div className="bar" />
              <h1>{job.title}</h1>
              {d.tagline && <p className="lede">{d.tagline}</p>}
              {!job.closed && !applied && !submitted && <div className="row" style={{ margin: '18px 0 28px' }}><a className="btn accent" href="#apply">Apply now</a></div>}
              {(applied || submitted) && <div className="row" style={{ margin: '18px 0 28px' }}><span className="chip ok">Application received</span></div>}
              {job.closed && (
                <div className="card" role="status" style={{ margin: '18px 0 28px' }}>
                  <h2>This role is closed</h2>
                  <p className="sub">We are no longer accepting applications for this role. Thank you for your interest.</p>
                </div>
              )}
              <div className="card">
                {d.introTitle && <h2>{d.introTitle}</h2>}
                {d.intro.map((p, i) => <p key={i} className="pub-p">{p}</p>)}
                <List title="What you will do" items={d.responsibilities} />
                <List title="What you bring" items={d.mustHaves} />
                <List title="Good to have" items={d.goodToHave} />
                {d.mindset && <List title={d.mindset.intro || 'How we work'} items={d.mindset.points} />}
              </div>
              {!job.closed && (applied
                ? <div className="card" role="status" id="apply"><h2>Application received</h2><p className="sub">Thank you for applying for {job.title}. A person on our team will read it and get back to you.</p></div>
                : <ApplyForm job={job} onDone={markApplied} />)}
            </>
          );
        })()}
      </main>
    </div>
  );
}
