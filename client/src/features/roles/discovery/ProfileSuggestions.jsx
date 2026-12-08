import { useEffect, useRef, useState } from 'react';
import { api } from '../../../api/endpoints';
import { useDiscovery, useRun } from '../../../api/hooks';
import { Working } from '../../../components/ui/Working';

const FIT = { strong: ['ok', 'Strong match'], possible: ['warn', 'Possible'], weak: ['', 'Weak match'] };

function Person({ p, onDismiss }) {
  const [tone, label] = FIT[p.fit] || FIT.possible;
  return (
    <div className="box pcard">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <b>{p.full_name}</b>
        <span className={`chip ${tone}`}>{label}</span>
      </div>
      <div className="sub">{[p.headline, p.location].filter(Boolean).join(' · ')}</div>
      <p className="why">{p.reason}</p>
      <div className="row">
        <a className="btn sm accent" href={p.profile_url} target="_blank" rel="noopener noreferrer nofollow">View on LinkedIn</a>
        <button className="btn sm" onClick={() => onDismiss(p.id)}>Not for this role</button>
      </div>
    </div>
  );
}

/**
 * "People who may fit": once the job description is approved, the Profile Finder agent plans a search, runs it and
 * lists public profiles as small cards with a reason each. Nobody is contacted.
 */
export function ProfileSuggestions({ role }) {
  const run = useRun();
  const q = useDiscovery(role.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);
  const approved = role.versions.some((v) => v.status === 'approved');
  const info = q.data;

  const search = async () => {
    setBusy(true);
    setError('');
    const r = await run(() => api.discovery.run(role.id), (d) => `Search finished. ${d.searches[0]?.new_count ?? 0} new people added.`, { onError: setError });
    setBusy(false);
    return r;
  };

  // Look for people once per approved job description. Results are kept and shown from the database until the job description changes.
  useEffect(() => {
    if (!info || started.current || !approved || !info.ready || info.searchedForCurrentJd) return;
    started.current = true;
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.ready, info?.searchedForCurrentJd, approved]);

  const head = (action) => <div className="row between"><h2>People who may fit</h2>{action}</div>;

  if (q.isLoading) return <div className="card">{head(null)}<Working>Loading…</Working></div>;
  if (q.isError) return <div className="card">{head(null)}<div className="err" role="alert">{q.error.message}</div></div>;

  const again = approved && info.ready && info.searches.length > 0
    ? (
      <span className="row" style={{ gap: 8 }}>
        {busy && <span className="spin" role="status" aria-label="Searching" />}
        <button className="btn sm" disabled={busy} onClick={search}>{busy ? 'Searching…' : 'Find more'}</button>
      </span>
    )
    : null;

  return (
    <div className="card">
      {head(again)}
      {!approved && <div className="kempty" style={{ marginTop: 14 }}>Approve the job description first. People are found from the approved version.</div>}
      {approved && !info.ready && <p className="note" style={{ marginTop: 14 }}>The search keys are missing on the server, so searching is not possible yet (see docs/SETUP.md).</p>}
      {busy && <div style={{ marginTop: 14 }}><Working>Finding people who may fit… this can take a minute or two.</Working></div>}
      {error && !busy && (
        <div className="err" role="alert" style={{ marginTop: 14 }}>
          {error} <button className="btn sm" style={{ marginLeft: 8 }} onClick={search}>Try again</button>
        </div>
      )}
      {!busy && info.suggestions.length > 0 && (
        <div className="pgrid">
          {info.suggestions.map((p) => <Person key={p.id} p={p} onDismiss={(id) => run(() => api.discovery.dismiss(role.id, id))} />)}
        </div>
      )}
      {!busy && !error && approved && info.ready && !info.suggestions.length && info.searches.length > 0 && (
        <div className="kempty" style={{ marginTop: 14 }}>No one in the experience range yet. Try “Find more” in a while.</div>
      )}
      <p className="note" style={{ marginTop: 14 }}>Public details only. Nobody is contacted.{info.experience ? ` Looking for about ${info.experience} of experience.` : ''}</p>
    </div>
  );
}
