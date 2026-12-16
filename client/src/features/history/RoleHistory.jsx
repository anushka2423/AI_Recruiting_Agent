import { useAudit } from '../../api/hooks';
import { QueryState } from '../../components/ui/Working';
import { timeAgo } from '../../lib/format';

/** Every step taken on one role: who did it, what, why and when. Shown as a tab on the role page. */
export function RoleHistory({ roleId }) {
  const q = useAudit({ roleId, limit: 200 });
  return (
    <QueryState query={q}>
      {(events) => (
        <>
          <p className="sub" style={{ margin: '0 0 12px' }}>Every step, reason and approval for this role is saved, so any decision can be explained later.</p>
          <div className="card tw" style={{ padding: '8px 12px' }}>
            <table className="tbl">
              <thead><tr><th>Who</th><th>Action</th><th>Reason</th><th>When</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td><span className={`chip ${e.actor_type === 'human' ? 'warn' : 'agent'}`}>{e.actor_label}</span></td>
                    <td><b style={{ fontWeight: 500 }}>{e.action}</b></td>
                    <td style={{ color: 'var(--ink-3)' }}>{e.reason}</td>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--ink-3)' }}>{timeAgo(e.created_at)}</td>
                  </tr>
                ))}
                {!events.length && <tr><td colSpan="4" className="empty">Nothing has happened on this role yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </QueryState>
  );
}
