import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../../api/endpoints';
import { JdBody } from './JdParts';

/** The job description as it is being written: shows whatever the writer has produced so far. */
function Draft({ p }) {
  return (
    <div className="doc streaming">
      <JdBody body={p} />
    </div>
  );
}

/**
 * Shown while a new role's first job description is being written. Starts the writer and streams the text onto
 * the page as it appears. When the draft is saved the role refreshes and the normal approval screen takes over.
 */
export function JdWriting({ role }) {
  const qc = useQueryClient();
  const started = useRef(false);
  const [partial, setPartial] = useState({});
  const [status, setStatus] = useState('Reading your brief…');
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setError('');
    api.roles.writeJd(role.id, (e) => {
      if (e.type === 'partial') { setPartial(e.partial); setStatus('Writing…'); }
      else if (e.type === 'status') setStatus(e.message);
      else if (e.type === 'busy') setWaiting(true);
      else if (e.type === 'error') setError(e.message);
      else if (e.type === 'done') qc.invalidateQueries();
    }).then(() => qc.invalidateQueries()).catch((err) => setError(err.message));
  }, [role.id, qc, tries]);

  // Another screen is already writing this draft: check back until it is saved.
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => qc.invalidateQueries({ queryKey: ['role', role.id] }), 2000);
    return () => clearInterval(t);
  }, [waiting, role.id, qc]);

  const retry = () => { started.current = false; setPartial({}); setWaiting(false); setTries((n) => n + 1); };

  return (
    <div className="card">
      <div className="row between">
        <div><h2>{role.title}</h2><p className="sub">{role.team} · {role.level} · {role.location}</p></div>
        {error ? <span className="chip warn">Stopped</span> : <span className="chip"><span className="dots" aria-hidden="true" /> {waiting ? 'Still being written…' : status}</span>}
      </div>
      <div className="hr" />
      {error && <div className="err" role="alert">{error} <button className="btn sm" onClick={retry}>Try again</button></div>}
      {!error && !Object.keys(partial).length && <p className="note">The job description will appear here as it is written. It stays a draft until you approve it.</p>}
      <Draft p={partial} />
    </div>
  );
}
