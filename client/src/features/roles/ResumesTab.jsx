import { useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { useRun } from '../../api/hooks';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/Toast';
import { timeAgo } from '../../lib/format';
import { ResumeViewer } from '../pipeline/ResumeViewer';

export function ResumesTab({ role, applications, onDone }) {
  const run = useRun();
  const toast = useToast();
  const input = useRef();
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null);
  const withFiles = applications.filter((a) => a.resume_path);

  async function upload(files) {
    if (!files?.length) return;
    setBusy(true);
    const r = await run(() => api.roles.addResumes(role.id, files));
    setBusy(false);
    if (!r) return;
    const dup = r.duplicates.length;
    toast(`${r.added.length} resume${r.added.length === 1 ? '' : 's'} added to Applied${dup ? ` · ${dup} already added` : ''}${r.failed.length ? ` · ${r.failed.length} failed` : ''}.`);
    if (r.added.length) onDone();
  }

  return (
    <>
      <div className="card">
        <h2>Add resumes</h2>
        <p className="sub">You can add resumes at any time, even after interviews have started. New applicants appear under Applied. A resume with the same name is not added twice.</p>
          <label className={`drop ${over ? 'over' : ''}`} style={{ marginTop: 16 }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}>
            <div className="ic"><Icon name="upload" /></div>
            <b>{busy ? 'Uploading…' : 'Drop resumes here'}</b>
            <div className="sub">or click to browse · PDF or Word · up to 20 files at once, 10 MB each</div>
            <input ref={input} className="sr" type="file" multiple accept=".pdf,.doc,.docx" disabled={busy} onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
          </label>
        <p className="note" style={{ marginTop: 14 }}>Candidates agree when they apply, and their details are used only for hiring.</p>
      </div>
      <div className="card">
        <h2>Added to this role</h2>
        {withFiles.length ? (
          <div className="files">
            {withFiles.map((a) => (
              <div className="file" key={a.id}>
                <Icon name="file" /><span className="nm">{a.resume_filename}</span>
                <small>{a.resume_size_kb} KB · {timeAgo(a.applied_at)}</small>
                <button className="btn sm" type="button" onClick={() => setViewing(a)}>View resume</button>
              </div>
            ))}
          </div>
        ) : <p className="sub">Nothing added yet.</p>}
      </div>
      {viewing && <ResumeViewer application={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
