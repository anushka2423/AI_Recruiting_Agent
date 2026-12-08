import { useNavigate } from 'react-router-dom';
import { api } from '../../api/endpoints';
import { useRun, useSettings } from '../../api/hooks';
import { Icon } from '../../components/ui/Icon';
import { timeAgo } from '../../lib/format';
import { useBusy } from '../../lib/useBusy';

export const APPROVAL_LABEL = { jd: 'Job description', rejection_message: 'Decline email' };

export function ApprovalRow({ approval: a }) {
  const nav = useNavigate();
  const run = useRun();
  const paused = useSettings().data?.paused;
  const [approving, guard] = useBusy();
  const review = () => nav(a.type === 'jd' ? `/roles/${a.role_id}?tab=jd` : `/roles/${a.role_id}?tab=cands&c=${a.application_id}`);
  return (
    <div className="ap">
      <div className="ico"><Icon name="lock" /></div>
      <div style={{ minWidth: 0 }}>
        <b>{APPROVAL_LABEL[a.type]} · {a.role?.title}</b>
        <small>{a.summary} · {timeAgo(a.created_at)}</small>
      </div>
      <div className="row">
        <button className="btn sm" disabled={approving} onClick={review}>Review</button>
        {<button className="btn sm accent" disabled={paused || approving} onClick={() => guard(() => run(() => api.approvals.approve(a.id), 'Approved.'))}>{approving ? 'Approving…' : 'Approve'}</button>}
      </div>
    </div>
  );
}
