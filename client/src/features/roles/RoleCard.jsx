import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';
import { roleStage, STAGE4 } from '../../lib/constants';
import { timeAgo } from '../../lib/format';

export const roleNeeds = (r) => r.pendingApprovals + (r.applicationCounts?.round1_done || 0);

export function RoleCard({ role: r, index }) {
  const stage = roleStage(r);
  const needs = roleNeeds(r);
  const status = !r.jdApproved ? 'Job description waiting for your approval' : `${r.applicationTotal} applicants${needs ? ` · ${needs} waiting for you` : ''}`;
  return (
    <Link className="rcard" to={`/roles/${r.id}`}>
      <div className="row between">
        <span className="badge">{String(index + 1).padStart(2, '0')}</span>
        {needs || !r.jdApproved ? <span className="chip warn"><Icon name="lock" /> Needs you</span> : <span className="chip">Up to date</span>}
      </div>
      <div><h3>{r.title}</h3><div className="meta">{r.team} · {r.location}</div></div>
      <div className="prog" aria-label={`Step ${stage + 1} of 4`}>{STAGE4.map((s, k) => <i key={s} className={k <= stage ? 'on' : ''} />)}</div>
      <div className="meta">{STAGE4[stage]} · {status}</div>
      <div className="ft"><span>{r.applicationTotal} applicants</span><span>Opened {timeAgo(r.created_at)}</span></div>
    </Link>
  );
}
