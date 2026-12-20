import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Working } from '../components/ui/Working';
import { useAuth } from './AuthContext';

/** Everything inside needs a signed-in person. Others are sent to the sign-in page and brought back after. */
export function RequireAuth() {
  const { status } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <div className="auth-wrap"><Working>Checking your sign-in…</Working></div>;
  if (status !== 'in') return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <Outlet />;
}

/** Admin-only pages. Employees land on the home page: they never see these screens. */
export function RequireAdmin() {
  const { isAdmin } = useAuth();
  return isAdmin ? <Outlet /> : <Navigate to="/" replace />;
}

/** Hiring-team screens. Interviewers without approval access only see their own interviews, so they are sent there. */
export function RequireStaff() {
  const { restricted } = useAuth();
  return restricted ? <Navigate to="/interviews" replace /> : <Outlet />;
}
