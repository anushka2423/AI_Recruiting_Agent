import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useRole, useRoleApplications } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { Gate } from '../../components/ui/Gate';
import { Icon } from '../../components/ui/Icon';
import { QueryState } from '../../components/ui/Working';
import { roleStage, SELECTED_STATES, STAGE4 } from '../../lib/constants';
import { timeAgo } from '../../lib/format';
import { BookInterviewModal } from '../pipeline/BookInterviewModal';
import { CandidateDrawer } from '../pipeline/CandidateDrawer';
import { KanbanBoard } from '../pipeline/KanbanBoard';
import { JdPanel } from './jd/JdPanel';
import { RoleHistory } from '../history/RoleHistory';
import { QuestionsEditor } from './questions/QuestionsEditor';
import { RunShortlisting } from './RunShortlisting';
import { IntakeToggle } from './share/IntakeStatus';
import { SharePanel } from './share/SharePanel';
import { NotEligibleTab } from './NotEligibleTab';
import { SelectedTab } from './SelectedTab';
import { SourcingTab } from './SourcingTab';

function ProgressTrack({ stage, onGo }) {
  return (
    <div className="sec track">
      {STAGE4.map((s, k) => (
        <button type="button" key={s} className={`tk ${k < stage ? 'done' : k === stage ? 'now' : ''}`} onClick={() => onGo(k)} aria-label={`Go to ${s}`}>
          <div className="n">Step {k + 1}</div><b>{s}</b>
          <small className="note">{k < stage ? 'Complete' : k === stage ? 'In progress' : 'Not started'}</small>
        </button>
      ))}
    </div>
  );
}

/** The job description tab. */
function JdTab({ role }) {
  return <JdPanel role={role} />;
}

export function RolePage() {
  const { roleId } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const roleQ = useRole(roleId);
  const appsQ = useRoleApplications(roleId);
  const [book, setBook] = useState(null); // { app, round }
  const tab = sp.get('tab') || 'cands';
  const openId = sp.get('c');

  const setTab = (t) => setSp({ tab: t }, { replace: true });
  const open = (id) => { const next = new URLSearchParams(sp); next.set('c', id); setSp(next, { replace: true }); };
  const close = () => { const next = new URLSearchParams(sp); next.delete('c'); setSp(next, { replace: true }); };

  const goStep = (k) => {
    setTab(k === 0 ? 'jd' : 'cands');
    setTimeout(() => {
      const el = k === 0 ? document.querySelector('.tabs') : document.querySelector(`.kcol:nth-child(${k === 1 ? 1 : k === 2 ? 3 : 4})`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }, 80);
  };

  return (
    <QueryState query={roleQ}>
      {(role) => {
        const all = appsQ.data || [];
        const selected = all.filter((a) => SELECTED_STATES.includes(a.state));
        const notEligible = all.filter((a) => a.state === 'screened_out');
        const apps = all.filter((a) => !SELECTED_STATES.includes(a.state) && a.state !== 'screened_out'); // the board
        const needs = role.pendingApprovals.length + (role.applicationCounts.round1_done || 0);
        const stage = roleStage({ ...role, jdApproved: role.versions.some((v) => v.status === 'approved') });
        const tabs = [['cands', `Candidates (${apps.length})`], ['jd', 'Job description'], ['questions', 'Applicant questions'], ['sourcing', 'Find profiles'], ['share', 'Share'], ['selected', `Selected (${selected.length})`], ['noteligible', `Not eligible (${notEligible.length})`], ['history', 'History']];
        return (
          <>
            <div className="flowtop"><Link className="btn sm" to="/roles"><Icon name="back" /> All roles</Link></div>
            <PageHead over={`${role.team} · ${role.location}`} title={role.title} lede={`Owner: ${role.owner_name || '–'} · Opened ${timeAgo(role.created_at)}`}>
              <RunShortlisting role={role} />
              <IntakeToggle role={role} />
            </PageHead>
            <ProgressTrack stage={stage} onGo={goStep} />
            {needs > 0 && (
              <Gate title="Needs your approval" sub={`${needs} item${needs > 1 ? 's are' : ' is'} waiting for you on this role.`}>
                <button className="btn accent" onClick={() => nav('/approvals')}>Go to approvals</button>
              </Gate>
            )}
            <div className="tabs" role="tablist">
              {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
            </div>
            <div style={{ marginTop: 20 }}>
              {tab === 'cands' && <KanbanBoard applications={apps} onOpen={open} onBook={(app, round) => setBook({ app, round })} />}
              {tab === 'jd' && <JdTab role={role} />}
              {tab === 'selected' && <SelectedTab applications={selected} onOpen={open} />}
              {tab === 'questions' && <QuestionsEditor key={role.id} role={role} />}
              {tab === 'sourcing' && <SourcingTab key={role.id} role={role} />}
              {tab === 'share' && <SharePanel role={role} version={role.versions.find((v) => v.status === 'approved')} />}
              {tab === 'noteligible' && <NotEligibleTab applications={notEligible} onOpen={open} />}
              {tab === 'history' && <RoleHistory roleId={role.id} />}
            </div>
            {openId && <CandidateDrawer applicationId={openId} onClose={close} />}
            {book && <BookInterviewModal application={book.app} round={book.round} onClose={() => setBook(null)} />}
          </>
        );
      }}
    </QueryState>
  );
}
