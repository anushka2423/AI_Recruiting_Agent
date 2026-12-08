import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useApprovals, useRun, useSettings } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { Empty, QueryState } from '../../components/ui/Working';
import { useBusy } from '../../lib/useBusy';
import { ApprovalRow, APPROVAL_LABEL } from './ApprovalRow';

export function ApprovalsPage() {
  const q = useApprovals();
  const run = useRun();
  const paused = useSettings().data?.paused;
  const [filter, setFilter] = useState('All');
  const [approving, guard] = useBusy();

  return (
    <QueryState query={q}>
      {(all) => {
        const types = ['All', ...new Set(all.map((a) => a.type))];
        const list = all.filter((a) => filter === 'All' || a.type === filter);
        return (
          <>
            <PageHead over="Waiting for you" title="Approvals" lede="Everything that needs a person's OK before it goes live or out to a candidate.">
              {<button className="btn" disabled={!all.length || paused || approving} onClick={() => guard(() => run(api.approvals.approveAll, (r) => `${r.approved.length} approved.`))}>{approving ? 'Approving…' : `Approve all ${all.length || ''}`}</button>}
            </PageHead>
            <div className="sec">
              <div className="tools" role="group" aria-label="Filter">
                {types.map((t) => <button key={t} className={`btn sm ${filter === t ? 'primary' : ''}`} aria-pressed={filter === t} onClick={() => setFilter(t)}>{t === 'All' ? t : APPROVAL_LABEL[t]}</button>)}
              </div>
              <div className="card">{list.length ? list.map((a) => <ApprovalRow key={a.id} approval={a} />) : <Empty title="All clear">Items appear here when something needs your approval.</Empty>}</div>
              <p className="note" style={{ marginTop: 12 }}>Decline emails are drafts for now: approving one records your decision, but emails are not sent from this app yet. Offers are always made by people.</p>
            </div>
          </>
        );
      }}
    </QueryState>
  );
}
