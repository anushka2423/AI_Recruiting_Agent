import { useAuth } from '../../../auth/AuthContext';
import { api } from '../../../api/endpoints';
import { useAction } from '../../../api/hooks';

/**
 * Start or stop taking applications. A role stops by itself when it reaches its cap (100), and only an admin
 * can start it again. Everyone else sees the current status.
 */
export function IntakeToggle({ role }) {
  const { isAdmin } = useAuth();
  const closed = !!role.applications_closed_at;
  const toggle = useAction(() => api.roles.setApplicationsOpen(role.id, closed), {
    success: closed ? 'Started taking applications.' : 'Stopped taking applications.',
  });
  if (role.status !== 'open') return null;
  if (!isAdmin) return <span className="chip">{closed ? 'Applications stopped' : 'Taking applications'}</span>;
  return (
    <button className={closed ? 'btn accent' : 'btn'} disabled={toggle.isPending} onClick={() => toggle.mutate()}>
      {toggle.isPending ? 'Saving…' : closed ? 'Start applications' : 'Stop applications'}
    </button>
  );
}
