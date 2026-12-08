import { Link } from 'react-router-dom';
import { PageHead } from '../../components/layout/PageHead';
import { Icon } from '../../components/ui/Icon';

const STEPS = [
  { t: 'Start a new role', d: 'Click + New role and answer a few short questions: title, team, level, location and must-haves.', you: 'Describe the role.', gate: null, link: ['/new-role', 'Start a new role'] },
  { t: 'Review the job description', d: 'A first draft is written from your answers. Edit the wording, download it as a PDF or Word file if you want to share it, then approve it.', you: 'Edit and approve.', gate: 'Nothing goes live until you approve it.' },
  { t: 'Add resumes', d: 'Open the role under Roles and add resumes whenever you like, even after interviews have started. You can open any resume to read it.', you: 'Upload the resumes you receive.', gate: null, link: ['/roles', 'Go to roles'] },
  { t: 'Shortlist', d: 'Everyone stays visible on the board. Drag a card to Shortlisted, or open the candidate and choose Shortlist.', you: 'Decide who to shortlist.', gate: 'You choose who is shortlisted.' },
  { t: 'First interview', d: 'Arrange the interview with your team and record it on the candidate. After the call, add the interviewer’s feedback and recommendation.', you: 'Record the interview and feedback.', gate: null, link: ['/interviews', 'See interviews'] },
  { t: 'Move ahead or decline', d: 'Decide after the interview. Moving ahead opens second interviews. Declining creates a kind, clear email draft that waits for your approval.', you: 'Make the call.', gate: 'You approve every decline email.', link: ['/approvals', 'Go to approvals'] },
  { t: 'Second interview and offer', d: 'Record the second interview, then mark the person ready for an offer.', you: 'Decide and make the offer yourself.', gate: 'Offers are made by people only.' },
];
const TIPS = [
  ['Everything waiting for you', 'Open Approvals. Anything that needs your OK is listed there.'],
  ['Need to stop everything', 'Switch on Pause all at the top. Approvals and interview bookings are blocked until you switch it back.'],
  ['Changed your mind', 'Declined candidates can be reopened from their profile. Nothing is deleted by mistake.'],
  ['See what happened', 'History lists every change, who made it and why.'],
];
const PROMISES = [
  ['Respect for candidates', 'No silent rejections. A person approves every decline email.'],
  ['Privacy', 'Candidates agree when they apply. Details are used only for hiring, kept for 12 months (proposed) and deleted on request.'],
  ['People decide', 'Software helps organise the work. A person makes every hiring decision.'],
  ['Everything is recorded', 'Every change is saved with who made it and why.'],
];

export function WorkflowPage() {
  return (
    <>
      <PageHead over="How it works" title="Workflow" lede="A step-by-step guide to hiring with this app. You stay in charge at every step.">
        <Link className="btn primary" to="/new-role">+ New role</Link>
      </PageHead>
      <div className="sec manual">
        {STEPS.map((s, i) => (
          <div className="card mstep" key={s.t}>
            <div className="mnum">{i + 1}</div>
            <div className="mbody">
              <h2>{s.t}</h2><p>{s.d}</p>
              <div className="mmeta">
                <div><small>You</small><span>{s.you}</span></div>
                {s.gate && <div className="need"><small>Needs you</small><span><Icon name="lock" /> {s.gate}</span></div>}
              </div>
              {s.link && <Link className="btn sm" to={s.link[0]}>{s.link[1]} <Icon name="arrow" /></Link>}
            </div>
          </div>
        ))}
      </div>
      <div className="sec"><div className="h"><h2>Handy to know</h2></div><div className="gl">{TIPS.map(([a, b]) => <div className="box" key={a}><h4>{a}</h4><p style={{ fontSize: 14 }}>{b}</p></div>)}</div></div>
      <div className="sec"><div className="h"><h2>Our promises</h2></div><div className="gl">{PROMISES.map(([a, b]) => <div className="box" key={a}><h4>{a}</h4><p style={{ fontSize: 14 }}>{b}</p></div>)}</div></div>
    </>
  );
}
