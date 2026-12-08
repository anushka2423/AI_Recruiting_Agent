import { useAudit } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { QueryState } from '../../components/ui/Working';
import { timeAgo } from '../../lib/format';

export function HistoryPage() {
  const q = useAudit({ limit: 200 });
  return (
    <>
      <PageHead over="Everything is recorded" title="History" lede="Every step, reason and approval is saved, so any decision can be explained later." />
      <QueryState query={q}>
        {(events) => (
          <div className="sec card tw" style={{ padding: '8px 12px' }}>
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
                {!events.length && <tr><td colSpan="4" className="empty">Nothing has happened yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </QueryState>
    </>
  );
}
