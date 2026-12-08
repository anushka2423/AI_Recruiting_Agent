import { useState } from 'react';
import { useApplications, useRoles } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { QueryState } from '../../components/ui/Working';
import { NEXT_STEP, STATE_LABEL, tone } from '../../lib/constants';
import { initials } from '../../lib/format';
import { CandidateDrawer } from '../pipeline/CandidateDrawer';

export function CandidatesPage() {
  const [q, setQ] = useState('');
  const [state, setState] = useState('All');
  const [role, setRole] = useState('All');
  const [open, setOpen] = useState(null);
  const roles = useRoles();
  const apps = useApplications({ q, state, roleId: role });

  return (
    <>
      <PageHead over="Every applicant" title="Candidates" lede="Open a row to see the resume and to take the next step." />
      <div className="sec">
        <div className="tools">
          <input className="in" type="search" placeholder="Search by name" aria-label="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="in" aria-label="Filter by status" value={state} onChange={(e) => setState(e.target.value)}>
            <option value="All">All statuses</option>
            {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="in" aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="All">All roles</option>
            {(roles.data || []).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
        </div>
        <QueryState query={apps}>
          {(list) => (
            <div className="card tw" style={{ padding: '8px 12px' }}>
              <table className="tbl">
                <thead><tr><th>Candidate</th><th>Role</th><th>Status</th><th>Source</th><th>Next step</th></tr></thead>
                <tbody>
                  {list.map((a) => (
                    <tr key={a.id} className="rowb" tabIndex={0} onClick={() => setOpen(a.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(a.id)}>
                      <td><div className="who3"><span className="av">{initials(a.candidate.full_name)}</span><b>{a.candidate.full_name}</b></div></td>
                      <td>{a.role.title}</td>
                      <td><span className={`chip ${tone(a.state)}`}>{STATE_LABEL[a.state]}</span></td>
                      <td>{a.candidate.source_channel}</td>
                      <td style={{ color: 'var(--ink-3)' }}>{NEXT_STEP[a.state]}</td>
                    </tr>
                  ))}
                  {!list.length && <tr><td colSpan="5" className="empty">No candidates match.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
      </div>
      {open && <CandidateDrawer applicationId={open} onClose={() => setOpen(null)} />}
    </>
  );
}
