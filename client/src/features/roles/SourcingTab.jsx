import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/endpoints';
import { useAction, useSourcing } from '../../api/hooks';
import { Chip } from '../../components/ui/Chip';
import { QueryState } from '../../components/ui/Working';

const NAME = { linkedin: 'LinkedIn', indeed: 'Indeed' };

function Verdict({ s }) {
  if (!s) return <Chip>Not checked</Chip>;
  return s.eligible ? <Chip tone="ok">Eligible · {s.score}</Chip> : <Chip tone="warn">Not eligible</Chip>;
}

function Checks({ s }) {
  if (!s) return null;
  const missing = (s.checks || []).filter((c) => !c.met).map((c) => c.requirement);
  return (
    <p className="note" style={{ margin: '4px 0' }}>
      {s.eligible ? 'Shows every must-have.' : missing.length ? `Not shown on the profile: ${missing.join(', ')}.` : ''} {s.summary}
    </p>
  );
}

function ProfileCard({ p }) {
  return (
    <div className="box" style={{ marginBottom: 10 }}>
      <div className="row between"><b>{p.rank ? `#${p.rank} · ` : ''}{p.fullName}</b><span className="row" style={{ gap: 6 }}>{p.isSample && <Chip tone="warn">Sample</Chip>}<Verdict s={p.screening} /></span></div>
      <div className="sub" style={{ margin: '2px 0 6px' }}>{p.headline}</div>
      <div className="note">{[p.location, p.experienceYears != null && `${p.experienceYears} yrs`].filter(Boolean).join(' · ')}</div>
      {p.summary && <p style={{ fontSize: 14, margin: '6px 0' }}>{p.summary}</p>}
      <Checks s={p.screening} />
      <div className="row" style={{ gap: 6 }}>{p.skills.map((s) => <Chip key={s}>{s}</Chip>)}</div>
      {p.profileUrl && <a className="link" href={p.profileUrl} target="_blank" rel="noreferrer">Open profile</a>}
    </div>
  );
}

/** Profiles found for the role on LinkedIn and Indeed. The first load gives 5 from each source; every press adds 5 more. All are saved, checked against the role's must-haves (eligibility), and ranked best first. */
export function SourcingTab({ role }) {
  const q = useSourcing(role.id);
  const load = useAction(() => api.roles.loadSourcing(role.id), { success: (r) => {
    const found = Object.values(r.eligibleAdded || {}).reduce((a, b) => a + b, 0);
    const all = Object.values(r.added).reduce((a, b) => a + b, 0);
    if (r.stopped === 'unchecked') return `Added ${all} profiles. They were not checked for eligibility (no must-haves, or the AI is not set up).`;
    return found ? `Added ${found} eligible profile${found === 1 ? '' : 's'} (looked at ${all}).` : `Looked at ${all} profiles and none were eligible. Try broader must-haves.`;
  } });
  const screen = useAction(() => api.roles.screenSourcing(role.id), { success: (r) => (r.screening?.skipped || `Checked ${r.screening.checked} profile${r.screening.checked === 1 ? '' : 's'}.`) });
  const started = useRef(false);
  const [visible, setVisible] = useState(10); // eligible profiles shown per source, 10 at a time
  const empty = q.data && !q.data.total;
  useEffect(() => {
    if (empty && !started.current) { started.current = true; load.mutate(); } // the first 5 and 5
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empty]);

  return (
    <QueryState query={q}>
      {({ profiles, counts, sources, batchSize, eligible, unchecked, criteria }) => {
        const hidden = sources.some((k) => counts[k] > visible);
        const more = () => (hidden ? setVisible((v) => v + batchSize) : load.mutate(undefined, { onSuccess: () => setVisible((v) => v + batchSize) }));
        return (
        <>
          <div className="row between" style={{ marginBottom: 12 }}>
            <p className="sub" style={{ margin: 0 }}>{sources.map((k) => `${Math.min(counts[k], visible)} of ${counts[k]} eligible from ${NAME[k]}`).join(' · ')}{unchecked ? ` · ${unchecked} not checked yet` : ''}. Saved for this role.</p>
            <span className="row" style={{ gap: 8 }}>
              {unchecked > 0 && <button className="btn" disabled={screen.isPending || load.isPending} onClick={() => screen.mutate()}>{screen.isPending ? 'Checking…' : 'Check eligibility'}</button>}
              <button className="btn accent" disabled={load.isPending || screen.isPending} onClick={more}>{load.isPending ? 'Finding and checking profiles. This can take a few minutes…' : `Show ${batchSize} more eligible`}</button>
            </span>
          </div>
          {profiles.some((p) => p.isSample) && <p className="note" role="note" style={{ marginBottom: 12 }}>These are sample profiles made from the role. Live profile data needs Apify to be connected.</p>}
          {(load.isError || screen.isError) && <div className="err card flat" role="alert">{(load.error || screen.error).message}</div>}
          <div className="note" role="note" style={{ marginBottom: 12 }}>
            {criteria?.basis === 'role_fit'
              ? <p style={{ margin: 0 }}>None of this role's must-haves can be seen on a profile, so eligibility is checked on role fit instead: relevant hands-on work for the role and its experience range.</p>
              : <p style={{ margin: 0 }}>Eligible means every technical must-have is shown on the profile: {criteria?.checked?.length ? criteria.checked.join(' · ') : 'none set'}.</p>}
            {criteria?.interview?.length > 0 && <p style={{ margin: '4px 0 0' }}>Not checked here, because a profile cannot show them (ask at the interview): {criteria.interview.join(' · ')}.</p>}
            <p style={{ margin: '4px 0 0' }}>The number next to Eligible is a score out of 100 that ranks the eligible ones. Each press looks through up to 100 profiles until it finds {batchSize} new eligible ones.</p>
          </div>
          <div className={sources.length > 1 ? 'grid2' : ''} style={{ alignItems: 'start' }}>
            {sources.map((s) => (
              <div key={s}>
                <h3 style={{ marginBottom: 10 }}>{NAME[s]}</h3>
                {profiles.filter((p) => p.source === s).slice(0, visible).map((p) => <ProfileCard key={p.id} p={p} />)}
                {!counts[s] && !load.isPending && <p className="note">No eligible profiles yet.</p>}
              </div>
            ))}
          </div>
        </>
        );
      }}
    </QueryState>
  );
}
