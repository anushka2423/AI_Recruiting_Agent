import { useState } from 'react';
import { api } from '../../api/endpoints';
import { useRun, useSettings } from '../../api/hooks';
import { Icon } from '../../components/ui/Icon';
import { useToast } from '../../components/ui/Toast';
import { Chip } from '../../components/ui/Chip';
import { INTERVIEW_STATES, KANBAN, NEXT_STEP, STATE_LABEL, tone } from '../../lib/constants';
import { DeleteCandidateButton } from './DeleteCandidateButton';
import { initials, slotLabel } from '../../lib/format';

const columnOf = (state) => KANBAN.findIndex((c) => c.states.includes(state));

function CandidateCard({ app, onOpen, onKey, draggable, moving }) {
  const iv = [...(app.interviews || [])].filter((i) => i.status !== 'cancelled').sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const needs = app.state === 'round1_done';
  return (
    <div className={`kc2${moving ? ' moving' : ''}`} draggable={draggable && !moving} aria-busy={moving || undefined} tabIndex={0} role="button" data-id={app.id}
      aria-label={`${app.candidate.full_name}, ${STATE_LABEL[app.state]}. Enter to open. Arrow keys to move between columns.`}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', app.id); e.currentTarget.classList.add('dragging'); }}
      onDragEnd={(e) => e.currentTarget.classList.remove('dragging')}
      onClick={() => onOpen(app.id)} onKeyDown={(e) => onKey(e, app)}>
      <div className="kt">
        <span className="av">{initials(app.candidate.full_name)}</span>
        <div className="kn"><b>{app.candidate.full_name}</b><small>{moving ? 'Updating…' : `via ${app.candidate.source_channel}`}</small></div>
        {moving && <span className="spin" role="status" aria-label="Updating" style={{ marginLeft: 'auto' }} />}
      </div>
      <div className="kchips"><Chip tone={tone(app.state)}>{STATE_LABEL[app.state]}</Chip>{app.on_hold && <Chip tone="warn">On hold</Chip>}{app.shortlist_rank && <Chip tone="ok">#{app.shortlist_rank} · {app.screening?.score}</Chip>}{!app.shortlist_rank && app.screening?.eligible && ['applied'].includes(app.state) && <Chip>Eligible · {app.screening.score}</Chip>}</div>
      {iv && ['round1_scheduled', 'round2_scheduled', 'round1_done'].includes(app.state) && <div className="kmeta"><Icon name="cal" /> {iv.interviewer} · {iv.status === 'awaiting_interviewer' ? 'waiting for interviewer' : iv.status === 'awaiting_candidate' ? 'waiting for candidate' : slotLabel(iv.scheduled_at)}</div>}
      <div className="kfoot">
        <div className={`knext ${needs ? 'need' : ''}`}>{needs && <span className="dotflag" />}{NEXT_STEP[app.state]}</div>
        {!moving && <DeleteCandidateButton app={app} />}
      </div>
    </div>
  );
}

/**
 * Kanban board. Everyone stays visible at every stage.
 * Moves that need a person's decision (moving ahead, declining) still go through the approval steps.
 */
export function KanbanBoard({ applications, onOpen, onBook }) {
  const run = useRun();
  const toast = useToast();
  const paused = useSettings().data?.paused;
  const [query, setQuery] = useState('');
  const [over, setOver] = useState(null);
  const [movingId, setMovingId] = useState(null); // the card whose move is being saved
  const shown = applications.filter((a) => !query || a.candidate.full_name.toLowerCase().includes(query.toLowerCase()));

  async function moveTo(app, colIndex) {
    if (movingId) return; // one move at a time
    setMovingId(app.id);
    try { await moveCard(app, colIndex); } finally { setMovingId(null); }
  }

  async function moveCard(app, colIndex) {
    const col = KANBAN[colIndex];
    if (columnOf(app.state) === colIndex) return;
    const inInterviews = INTERVIEW_STATES.includes(app.state);
    const name = app.candidate.full_name;
    if (col.key === 'closed') { await run(() => api.applications.decline(app.id), (r) => (r?.mail?.sent ? `${name} declined and the decline email was sent.` : { error: `${name} was declined, but the email was not sent: ${r?.mail?.reason || 'unknown reason'}` })); return; }
    let state = app.state;
    if (state === 'rejected') {
      const r = await run(() => api.applications.reopen(app.id), `${name} is back in the process.`);
      if (!r) return;
      state = r.application.state;
    }
    if (col.key === 'applied') {
      if (inInterviews) { toast('Already in interviews. Open the candidate to change their step.'); onOpen(app.id); return; }
      if (state !== 'applied') await run(() => api.applications.move(app.id, 'applied'), `${name} moved back to Applied.`);
      return;
    }
    if (col.key === 'shortlisted') {
      if (inInterviews) { toast('Already in interviews. Open the candidate to change their step.'); onOpen(app.id); return; }
      if (state !== 'shortlisted') await run(() => api.applications.move(app.id, 'shortlisted'), `${name} shortlisted.`);
      return;
    }
    if (col.key === 'interview') {
      // Straight from Applied or from Shortlisted: pick the interviewer.
      if (state === 'shortlisted' || state === 'applied') { if (paused) toast('Everything is paused. Switch the pause off to continue.'); else onBook(app, 1); return; }
      if (!inInterviews) { toast('Open the candidate to change their step.'); onOpen(app.id); }
      return;
    }
    if (col.key === 'second') {
      toast('The second round needs interview feedback and your approval. Opening the candidate.');
      onOpen(app.id);
    }
  }

  const onKey = (e, app) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(app.id); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const to = columnOf(app.state) + (e.key === 'ArrowRight' ? 1 : -1);
      if (to < 0 || to >= KANBAN.length) return;
      moveTo(app, to).then(() => setTimeout(() => document.querySelector(`.kc2[data-id="${app.id}"]`)?.focus(), 60));
    }
  };

  if (!applications.length) {
    return (
      <div className="card empty"><b>No applicants yet</b><br />Applications appear here as people apply through the apply link.</div>
    );
  }

  return (
    <>
      <div className="ktools">
        <input className="in" type="search" placeholder="Search candidates" aria-label="Search candidates" value={query} onChange={(e) => setQuery(e.target.value)} />
        <span className="note">{shown.length} of {applications.length} candidates · drag a card to move it, or focus it and use the arrow keys</span>
      </div>
      <div className="kan" role="group" aria-label="Candidate board">
        {KANBAN.map((c, ci) => {
          const list = shown.filter((a) => c.states.includes(a.state)).sort((a, b) => b.applied_at.localeCompare(a.applied_at));
          return (
            <section key={c.key} className={`kcol ${over === ci ? 'over' : ''}`} aria-label={c.title}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(ci); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); setOver(null); const app = applications.find((a) => a.id === e.dataTransfer.getData('text/plain')); if (app) moveTo(app, ci); }}>
              <header className="kh"><span className="kd" style={{ background: c.dot }} /><div><h4>{c.title}</h4><small>{c.sub}</small></div><span className="kn2">{list.length}</span></header>
              <div className="klist">
                {list.map((a) => <CandidateCard key={a.id} app={a} draggable moving={movingId === a.id} onOpen={onOpen} onKey={onKey} />)}
                {!list.length && <div className="kempty">{c.hint}</div>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
