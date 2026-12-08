import { useState } from 'react';
import { api } from '../../../api/endpoints';
import { useRun, useSettings } from '../../../api/hooks';
import { Gate } from '../../../components/ui/Gate';
import { Icon } from '../../../components/ui/Icon';
import { DownloadButtons, JdDocument, JdEditor } from './JdParts';
import { JdWriting } from './JdWriting';
import { useBusy } from '../../../lib/useBusy';

/** The job description card: shared by the "New role" wizard and the role's Job description tab. */
export function JdPanel({ role, wizard = false, onApproved }) {
  const run = useRun();
  const paused = useSettings().data?.paused;
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [approving, guard] = useBusy();

  if (!role.versions.length) return <JdWriting role={role} />;

  const pending = role.versions.find((v) => v.status === 'pending');
  const approved = role.versions.find((v) => v.status === 'approved');
  const shown = pending || approved;
  const approval = pending && role.pendingApprovals.find((a) => a.jd_version_id === pending.id);

  const approve = async () => {
    const r = await guard(() => run(() => api.approvals.approve(approval.id), wizard ? 'Job description approved. The role is now under Roles.' : 'Job description approved.'));
    if (r) onApproved?.();
  };

  return (
    <div className="card">
      <div className="row between">
        <div>
          <h2>{wizard ? role.title : 'Job description'}</h2>
          <p className="sub">{wizard ? `${role.team} · ${role.level} · ${role.location}` : `${approved && !pending ? 'Live version ' + approved.version : pending && !approved ? 'Waiting for your approval' : 'Live version ' + approved?.version} · ${role.level} · ${role.location}`}</p>
        </div>
        {approved && !pending
          ? <span className="chip ok"><Icon name="check" /> Approved · version {approved.version}</span>
          : <span className="chip warn"><Icon name="lock" /> Not live yet · version {pending?.version}</span>}
      </div>

      {pending && !approved && (
        <Gate title="Needs your approval · Job description" sub="Nothing goes live until you approve. Every approved version is kept.">
          {<button className="btn" disabled={approving} onClick={() => setEditing(true)}>Edit wording</button>}
          {<button className="btn accent" disabled={paused || approving} onClick={approve}>{approving ? 'Approving…' : 'Approve job description'}</button>}
        </Gate>
      )}
      {pending && approved && (
        <Gate title={`New version waiting · version ${pending.version}`} sub="The current version stays live until you approve this one.">
          {<button className="btn" disabled={approving} onClick={() => run(() => api.approvals.reject(approval.id), 'Kept the current version.')}>Keep current version</button>}
          {<button className="btn" disabled={approving} onClick={() => setEditing(true)}>Edit wording</button>}
          {<button className="btn accent" disabled={paused || approving} onClick={approve}>{approving ? 'Approving…' : 'Approve new version'}</button>}
        </Gate>
      )}

      <div style={{ marginTop: 12 }}><DownloadButtons role={role} version={shown} /></div>
      <div className="hr" />
      {editing && pending
        ? <JdEditor version={pending} onCancel={() => setEditing(false)} onSave={async (body) => { if (await run(() => api.roles.updateJd(pending.id, body), 'Saved.')) setEditing(false); }} />
        : <JdDocument version={shown} />}

      {!wizard && !pending && (
        <div className="row between" style={{ marginTop: 16 }}>
          <label className="f" style={{ flex: 1, minWidth: 220 }}>Need changes?
            <input className="in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Add that travel is occasional" />
          </label>
          <button className="btn" style={{ alignSelf: 'flex-end' }} onClick={async () => { if (await run(() => api.roles.reviseJd(role.id, note), 'A new version is ready to edit. The current version stays live.')) setNote(''); }}>
            <Icon name="spark" /> Start a new version
          </button>
        </div>
      )}
      {wizard && approved && !pending && (
        <div style={{ marginTop: 16 }}><Gate ok title="Approved · Job description" sub="This role is now under Roles. You can add resumes there at any time.">
          <button className="btn primary" onClick={onApproved}>Continue <Icon name="arrow" /></button>
        </Gate></div>
      )}
    </div>
  );
}
