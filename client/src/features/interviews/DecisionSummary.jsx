import { Chip } from '../../components/ui/Chip';

const STATUS = { submitted: 'Waiting for approval', approved: 'Final', rejected: 'Not approved' };

/** The decision on an interview, who made it, and the reasoning (shown for AI decisions and always for people to check). */
export function DecisionSummary({ interview: i }) {
  if (!i?.decision) return null;
  const adv = i.decision === 'advance';
  const ai = i.decision_by === 'ai';
  return (
    <div className="box" style={{ margin: '12px 0' }}>
      <div className="row between">
        <div className="row">
          <Chip tone={adv ? 'ok' : 'bad'}>{adv ? 'Move ahead' : 'Do not move ahead'}</Chip>
          <Chip tone={ai ? 'agent' : 'warn'}>{ai ? 'Decided by AI' : i.decision_by === 'human' ? 'Changed by a person' : 'Decided by the interviewer'}</Chip>
        </div>
        <span className="note">{STATUS[i.decision_status] || ''}</span>
      </div>
      {i.decision_reasoning && <p style={{ fontSize: 14, margin: '10px 0 0', whiteSpace: 'pre-wrap' }}><b>Reasoning: </b>{i.decision_reasoning}</p>}
      {i.decision_by === 'human' && i.ai_decision && (
        <p className="note" style={{ margin: '8px 0 0' }}>The AI had recommended {i.ai_decision.decision === 'advance' ? 'move ahead' : 'do not move ahead'}; a person chose differently.</p>
      )}
    </div>
  );
}
