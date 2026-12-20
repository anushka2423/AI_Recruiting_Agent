import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useApprovals, useSettings } from '../../api/hooks';
import { useAuth } from '../../auth/AuthContext';
import { ChangePasswordModal } from '../../features/auth/ChangePasswordModal';

const NAV = [
  ['/', 'Home', true], ['/roles', 'Roles'], ['/approvals', 'Approvals'], ['/candidates', 'Candidates'],
  ['/interviews', 'Interviews'],
];
const INTERVIEWER_NAV = [['/roles', 'Roles'], ['/interviews', 'Interviews']]; // interviewers see only what is assigned to them
const ADMIN_NAV = [['/team', 'Team']]; // employees and designations: admins only

const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

/** The person's circle in the top bar: their name and role, change password and sign out. */
function UserMenu({ user, isAdmin, onPassword, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="umenu" ref={ref}>
      <button type="button" className="me" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen((o) => !o)}>{initials(user?.fullName)}</button>
      {open && (
        <div className="umenu-pop" role="menu">
          <div className="umenu-who"><b>{user?.fullName}</b><span>{user?.email}</span><span className="chip" style={{ marginTop: 6 }}>{isAdmin ? 'Admin' : user?.designation?.name || (restricted ? 'Interviewer' : 'Employee')}</span></div>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onPassword(); }}>Change password</button>
          <button type="button" role="menuitem" onClick={onSignOut}>Sign out</button>
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const settings = useSettings();
  const { user, isAdmin, restricted, logout } = useAuth();
  const approvals = useApprovals(!restricted);
  const [pw, setPw] = useState(false);
  const paused = settings.data?.paused;
  const pending = approvals.data?.length || 0;
  const items = restricted ? INTERVIEWER_NAV : isAdmin ? [...NAV, ...ADMIN_NAV] : NAV;

  return (
    <>
      <header className="nav">
        <div className="nav-in">
          <Link className="brand" to="/">Hiring<br />Assistant</Link>
          <nav className="menu" aria-label="Primary">
            {items.map(([to, label, end]) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => [isActive ? 'active' : '', to === '/team' ? 'team' : ''].join(' ').trim()} aria-current={undefined}>
                {label}{to === '/approvals' && pending > 0 && <span className="ct">{pending}</span>}
              </NavLink>
            ))}
          </nav>
          {!restricted && <Link className="pill solid" to="/new-role">+ New role</Link>}
          <UserMenu user={user} isAdmin={isAdmin} onPassword={() => setPw(true)} onSignOut={logout} />
        </div>
        {paused && <div className="banner" role="alert">Everything is paused. No emails, invites or job posts will go out until you switch this off.</div>}
      </header>
      <main className="page"><Outlet /></main>
      <footer className="foot">The assistant helps review applications, but people make every final decision · Candidates can ask for a person to review</footer>
      {pw && <ChangePasswordModal onClose={() => setPw(false)} />}
    </>
  );
}
