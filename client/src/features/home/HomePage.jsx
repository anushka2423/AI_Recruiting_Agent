import { Link } from 'react-router-dom';
import { useApprovals, useAudit, useDashboard, useRoles } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { Empty, QueryState } from '../../components/ui/Working';
import { STATE_LABEL } from '../../lib/constants';
import { timeAgo } from '../../lib/format';
import { ApprovalRow } from '../approvals/ApprovalRow';
import { RoleCard } from '../roles/RoleCard';

function Feed({ events }) {
  return (
    <ul className="feed" style={{ marginTop: 8 }}>
      {events.map((e) => {
        const human = e.actor_type === 'human';
        return (
          <li key={e.id}>
            <span className={`who2 ${human ? 'h' : ''}`}>{human ? e.actor_label[0] : 'AI'}</span>
            <div><b style={{ fontWeight: 500 }}>{e.action}</b><small>{e.reason} · {timeAgo(e.created_at)}</small></div>
          </li>
        );
      })}
      {!events.length && <li><Empty>Nothing yet.</Empty></li>}
    </ul>
  );
}

export function HomePage() {
  const approvals = useApprovals();
  const roles = useRoles();
  const dash = useDashboard();
  const audit = useAudit({ limit: 4 });

  return (
    <>
      <PageHead over="Hiring overview" title="Welcome back" lede="Everything that needs you is below. Nothing reaches a candidate until a person approves it.">
        <Link className="btn primary" to="/new-role">+ New role</Link>
      </PageHead>
      <div className="cols">
        <div>
          <div className="card">
            <div className="row between"><h2>Needs your approval</h2><Link className="link" to="/approvals">Open inbox</Link></div>
            <div style={{ marginTop: 8 }}>
              <QueryState query={approvals}>{(list) => list.length ? list.slice(0, 3).map((a) => <ApprovalRow key={a.id} approval={a} />) : <Empty>Nothing is waiting for you.</Empty>}</QueryState>
            </div>
          </div>
          <div className="card">
            <h2>Where applicants are</h2>
            <p className="sub">Across all roles. Each applicant is in one step at a time.</p>
            <QueryState query={dash}>
              {(d) => {
                const rows = Object.keys(STATE_LABEL).map((k) => [STATE_LABEL[k], d.funnel[k] || 0]);
                const max = Math.max(1, ...rows.map((r) => r[1]));
                return <div style={{ marginTop: 14 }}>{rows.map(([label, n]) => <div className="fun" key={label}><span>{label}</span><div className="b"><i style={{ width: `${(n / max) * 100}%` }} /></div><span className="n">{n}</span></div>)}</div>;
              }}
            </QueryState>
          </div>
        </div>
        <div>
          <div className="card">
            <h2>At a glance</h2>
            <QueryState query={dash}>
              {(d) => (
                <div className="stack" style={{ marginTop: 10 }}>
                  <div className="tgt"><div className="top"><span>Open roles</span><span>{d.openRoles}</span></div></div>
                  <div className="tgt"><div className="top"><span>Applicants in total</span><span>{d.totalApplicants}</span></div></div>
                  <div className="tgt"><div className="top"><span>Waiting for your approval</span><span>{d.pendingApprovals}</span></div></div>
                </div>
              )}
            </QueryState>
          </div>
          <div className="card">
            <div className="row between"><h2>Recent activity</h2><Link className="link" to="/roles">Open a role for its history</Link></div>
            <QueryState query={audit}>{(events) => <Feed events={events} />}</QueryState>
          </div>
        </div>
      </div>
      <div className="sec">
        <div className="h"><h2>Roles</h2><Link className="link" to="/roles">View all</Link></div>
        <QueryState query={roles}>{(list) => list.length ? <div className="rgrid">{list.slice(0, 3).map((r, i) => <RoleCard key={r.id} role={r} index={i} />)}</div> : <div className="card"><Empty title="No roles yet">Start with <Link className="link" to="/new-role">a new role</Link>.</Empty></div>}</QueryState>
      </div>
    </>
  );
}
