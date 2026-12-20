import { Chip } from '../../components/ui/Chip';
import { DeleteCandidateButton } from '../pipeline/DeleteCandidateButton';
import { initials, timeAgo } from '../../lib/format';

/** People the shortlisting agent found to be missing a must-have. Nobody here is declined: a person can move them back to Applied. */
export function NotEligibleTab({ applications, onOpen }) {
  if (!applications.length) {
    return <div className="card empty"><b>No one here</b><br />Applicants who are missing a must-have appear here, with the reason.</div>;
  }
  return (
    <div className="pgrid">
      {applications.map((a) => {
        const missing = (a.screening?.checks || []).filter((c) => !c.met).map((c) => c.requirement);
        return (
          <div className="box pcard" key={a.id}>
            <div className="row between" style={{ alignItems: 'flex-start' }}>
              <div className="row" style={{ gap: 10 }}><span className="av">{initials(a.candidate.full_name)}</span><b>{a.candidate.full_name}</b></div>
              <Chip tone="warn">Not eligible</Chip>
            </div>
            <p className="why">Missing: {missing.join(', ') || 'a must-have'}</p>
            <div className="sub">Applied {timeAgo(a.applied_at)}</div>
            <div className="row between"><button className="btn sm accent" onClick={() => onOpen(a.id)}>Open</button><DeleteCandidateButton app={a} /></div>
          </div>
        );
      })}
    </div>
  );
}
