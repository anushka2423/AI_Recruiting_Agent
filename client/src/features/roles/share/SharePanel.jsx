import { useToast } from '../../../components/ui/Toast';
import { applyLink, copyText, listingFields, POST_JOB_URL } from '../../../lib/linkedin';

function useCopy() {
  const toast = useToast();
  return async (text, what) => toast((await copyText(text)) ? `${what} copied.` : 'Could not copy. Select the text and copy it by hand.');
}

/** The apply page link, and the LinkedIn job fields (title, location, type, description) ready to copy, for a role that is live. */
export function SharePanel({ role, version }) {
  const copy = useCopy();
  const link = applyLink(role.id);
  const body = version?.body || {};
  const wanted = ['Job title', 'Job location', 'Job type', 'Description'];
  const fields = listingFields(role, body, link).filter((f) => wanted.includes(f.label));
  const live = role.status === 'open' && !!version;

  if (!live) {
    return <div className="card"><h2>Share this job</h2><p className="sub">Approve the job description first. The apply link is ready as soon as the role is live.</p></div>;
  }
  return (
    <div className="stack">
      <div className="card">
        <h2>Apply page</h2>
        <p className="sub">Anyone with this link can read the job and apply, with the questions you set. Applications appear under Candidates.</p>
        <div className="row" style={{ marginTop: 12, flexWrap: 'nowrap' }}>
          <input className="in" style={{ marginTop: 0 }} readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Apply page link" />
          <button type="button" className="btn" onClick={() => copy(link, 'Apply link')}>Copy</button>
          <a className="btn" href={link} target="_blank" rel="noopener noreferrer">Open</a>
        </div>
      </div>

      <div className="card">
        <h2>Post on LinkedIn</h2>
        <p className="sub">
          Open <a href={POST_JOB_URL} target="_blank" rel="noopener noreferrer">Post job on LinkedIn</a>, then copy each field below into LinkedIn's form.
          You post it yourself, so nothing goes out without you.
        </p>
        <div className="stack" style={{ marginTop: 12 }}>
          {fields.map((f) => (
            <div key={f.label} className="box">
              <div className="row between"><b>{f.label}</b><button type="button" className="btn sm" onClick={() => copy(f.value, f.label)}>Copy</button></div>
              {f.long
                ? <textarea className="in" readOnly rows={10} value={f.value} aria-label={f.label} />
                : <div style={{ marginTop: 6, wordBreak: 'break-word' }}>{f.value}</div>}
              {f.hint && <span className="note">{f.hint}</span>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
