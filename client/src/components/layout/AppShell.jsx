import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAction, useApprovals, useSettings } from '../../api/hooks';
import { api } from '../../api/endpoints';

const NAV = [
  ['/', 'Home', true], ['/roles', 'Roles'], ['/approvals', 'Approvals'], ['/candidates', 'Candidates'],
  ['/interviews', 'Interviews'], ['/history', 'History'], ['/workflow', 'Workflow'],
];

export function AppShell() {
  const settings = useSettings();
  const approvals = useApprovals();
  const pause = useAction((paused) => api.setPaused(paused));
  const paused = settings.data?.paused;
  const pending = approvals.data?.length || 0;

  return (
    <>
      <header className="nav">
        <div className="nav-in">
          <Link className="brand" to="/">Hiring<br />Assistant</Link>
          <nav className="menu" aria-label="Primary">
            {NAV.map(([to, label, end]) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')} aria-current={undefined}>
                {label}{to === '/approvals' && pending > 0 && <span className="ct">{pending}</span>}
              </NavLink>
            ))}
          </nav>
          <div className="spacer" />
          <label className="pause" title="Stops every email, invite and job post at once">
            <input type="checkbox" className="sr" checked={!!paused} disabled={pause.isPending} onChange={(e) => pause.mutate(e.target.checked)} />
            <span className="sw" aria-hidden="true" /><span className="lbl">Pause all</span>
          </label>
          <Link className="pill solid" to="/new-role">+ New role</Link>
        </div>
        {paused && <div className="banner" role="alert">Everything is paused. No emails, invites or job posts will go out until you switch this off.</div>}
      </header>
      <main className="page"><Outlet /></main>
      <footer className="foot">The assistant helps review applications, but people make every final decision · Candidates can ask for a person to review</footer>
    </>
  );
}
