import { api } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import { useRun, usePendingInterviews } from '../../api/hooks';
import { Chip } from '../../components/ui/Chip';
import { timeAgo } from '../../lib/format';
import { slotLinkOf } from '../../lib/interviews';

/** Interviews still being arranged: waiting for the interviewer to approve times, then for the candidate to choose. */
export function PendingInterviews({ onOpen }) {
  const q = usePendingInterviews();
  const { user } = useAuth();
  const run = useRun();
  const rows = q.data || [];
  if (!rows.length) return null;
  return (
    <div className="sec">
      <div className="card">
        <h2 style={{ fontSize: 20 }}>Being arranged</h2>
        <p className="sub">Times are proposed automatically. The interviewer approves them, then the candidate chooses one.</p>
        {rows.map((i) => {
          const mine = i.interviewer_id === user?.id && i.status === 'awaiting_interviewer';
          return (
            <div className="ap noico" key={i.id}>
              <div style={{ minWidth: 0 }}>
                <b>{i.application.candidate.full_name} · {i.application.role.title}</b>
                <small>{i.round === 1 ? 'First' : 'Second'} interview with {i.interviewer} · asked {timeAgo(i.created_at)}</small>
              </div>
              <div className="row">
                <Chip tone="warn">{i.status === 'awaiting_interviewer' ? (mine ? 'Needs your approval' : 'Waiting for interviewer') : 'Waiting for candidate'}</Chip>
                {mine && <button className="btn sm accent" onClick={() => onOpen(i)}>Review times</button>}
                {!mine && i.status === 'awaiting_candidate' && i.slot_token && <button className="btn sm" onClick={() => run(async () => navigator.clipboard?.writeText(slotLinkOf(i.slot_token)), 'Candidate link copied.')}>Copy link</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
