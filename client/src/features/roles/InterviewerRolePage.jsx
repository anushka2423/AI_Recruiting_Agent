import { Link, useParams } from 'react-router-dom';
import { useState } from 'react';
import { useInterviews, useRole } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { Icon } from '../../components/ui/Icon';
import { Chip } from '../../components/ui/Chip';
import { QueryState } from '../../components/ui/Working';
import { slotLabel } from '../../lib/format';
import { InterviewFeedbackDrawer } from '../interviews/InterviewFeedbackDrawer';

const List = ({ title, items }) => (items?.length ? <section className="box" style={{ marginBottom: 12 }}><h4>{title}</h4><ul style={{ margin: 0, paddingLeft: 18 }}>{items.map((t) => <li key={t}>{t}</li>)}</ul></section> : null);

/** What an interviewer sees of a role: the job description and their own interviews for it. */
export function InterviewerRolePage() {
  const { roleId } = useParams();
  const roleQ = useRole(roleId);
  const ivQ = useInterviews({});
  const [open, setOpen] = useState(null);
  return (
    <QueryState query={roleQ}>
      {(role) => {
        const v = role.versions.find((x) => x.status === 'approved') || role.versions[0];
        const body = v?.body || {};
        const mine = (ivQ.data || []).filter((i) => i.application.role.id === role.id);
        return (
          <>
            <div className="flowtop"><Link className="btn sm" to="/roles"><Icon name="back" /> My roles</Link></div>
            <PageHead over={`${role.team} · ${role.location}`} title={role.title} lede="The job description, and the interviews assigned to you for this role." />
            <div className="sec card">
              <h2 style={{ fontSize: 20 }}>Your interviews</h2>
              {mine.map((i) => (
                <div className="ap noico" key={i.id}>
                  <div><b>{i.application.candidate.full_name}</b><small>{i.round === 1 ? 'First' : 'Second'} interview · {slotLabel(i.scheduled_at)}</small></div>
                  <div className="row"><Chip tone={i.status === 'completed' ? 'ok' : 'warn'}>{i.status === 'completed' ? 'Feedback in' : i.status === 'scheduled' ? 'Feedback due' : 'Being arranged'}</Chip><button className="btn sm" onClick={() => setOpen(i)}>Open</button></div>
                </div>
              ))}
              {!mine.length && !ivQ.isLoading && <p className="sub">Nothing assigned yet.</p>}
            </div>
            <div className="sec">
              {body.about && <section className="box" style={{ marginBottom: 12 }}><h4>About the role</h4><p style={{ fontSize: 14, whiteSpace: 'pre-wrap', margin: 0 }}>{body.about}</p></section>}
              <List title="Responsibilities" items={body.responsibilities} />
              <List title="Must-haves" items={body.mustHaves} />
            </div>
            {open && <InterviewFeedbackDrawer interview={open} onClose={() => setOpen(null)} />}
          </>
        );
      }}
    </QueryState>
  );
}
