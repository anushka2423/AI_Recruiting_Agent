import { Chip } from '../../components/ui/Chip';
import { DeleteCandidateButton } from '../pipeline/DeleteCandidateButton';
import { initials, timeAgo } from '../../lib/format';

/** People who finished the second round and were passed on to make an offer. They no longer appear on the board. */
export function SelectedTab({ applications, onOpen }) {
  if (!applications.length) {
    return <div className="card empty"><b>No selected candidates yet</b><br />People who finish the second round and are moved to the offer stage appear here.</div>;
  }
  return (
    <div className="pgrid">
      {applications.map((a) => (
        <div className="box pcard" key={a.id}>
          <div className="row between" style={{ alignItems: 'flex-start' }}>
            <div className="row" style={{ gap: 10 }}><span className="av">{initials(a.candidate.full_name)}</span><b>{a.candidate.full_name}</b></div>
            <Chip tone="ok">Selected</Chip>
          </div>
          <div className="sub">{[a.candidate.email, a.candidate.phone].filter(Boolean).join(' · ') || 'No contact details yet'}</div>
          <p className="why">With you to make an offer · updated {timeAgo(a.updated_at)}</p>
          <div className="row between"><button className="btn sm accent" onClick={() => onOpen(a.id)}>Open</button><DeleteCandidateButton app={a} /></div>
        </div>
      ))}
    </div>
  );
}
