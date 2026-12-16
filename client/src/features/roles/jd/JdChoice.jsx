import { useRef, useState } from 'react';
import { api } from '../../../api/endpoints';
import { useRun } from '../../../api/hooks';
import { Icon } from '../../../components/ui/Icon';
import { Working } from '../../../components/ui/Working';

/** Step 2 before a draft exists: have the assistant write the job description, or upload one you already have. */
export function JdChoice({ role, onWrite }) {
  const run = useRun();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upload = async (file) => {
    if (!file) return;
    setBusy(true); setError('');
    // The page switches to the review screen by itself once the draft is saved.
    await run(() => api.roles.uploadJd(role.id, file), 'Uploaded. Check the sections, edit if needed, then approve.', { onError: setError });
    setBusy(false);
    if (input.current) input.current.value = '';
  };

  return (
    <div className="card">
      <h2>{role.title}</h2>
      <p className="sub">How do you want to create the job description? You review and approve it either way.</p>
      {busy && <div style={{ marginTop: 16 }}><Working>Reading your file and sorting it into sections…</Working></div>}
      {error && <div className="err card flat" role="alert" style={{ marginTop: 16 }}>{error}</div>}
      <div className="grid2" style={{ marginTop: 20 }}>
        <div className="box stack">
          <h3>Write it for me</h3>
          <p className="sub" style={{ margin: 0 }}>The assistant drafts it from the role details and must-haves, in your company's tone.</p>
          <button type="button" className="btn accent" disabled={busy} onClick={onWrite}><Icon name="spark" /> Create a job description</button>
        </div>
        <div className="box stack">
          <h3>I have a job description</h3>
          <p className="sub" style={{ margin: 0 }}>Upload a PDF, Word (.docx) or text file. We keep your wording and split it into sections.</p>
          <input ref={input} type="file" hidden accept=".pdf,.docx,.txt" onChange={(e) => upload(e.target.files?.[0])} />
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}><Icon name="upload" /> {busy ? 'Reading…' : 'Upload a file'}</button>
        </div>
      </div>
    </div>
  );
}
