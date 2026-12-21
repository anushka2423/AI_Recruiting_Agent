import { useToast } from '../../components/ui/Toast';
import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { api } from '../../api/endpoints';
import { Working } from '../../components/ui/Working';
import { fullSlot } from '../../lib/format';
import { calendarEvent, googleUrl } from '../../lib/calendar';

/** After booking: one click to put the interview in the candidate's own calendar. */
function AddToCalendar({ offer }) {
  const ev = useMemo(() => calendarEvent(offer), [offer]);
  return (
    <div style={{ margin: '16px 0' }}>
      <a className="btn sm" href={googleUrl(ev)} target="_blank" rel="noreferrer">Add to Google Calendar</a>
    </div>
  );
}

/** The candidate's private page: pick one of the times the interviewer approved. No sign-in. */
export function SchedulePage() {
  const { token } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['schedule', token], queryFn: () => api.schedule.get(token), retry: false });
  const toast = useToast();
  const choose = useMutation({ mutationFn: (slot) => api.schedule.choose(token, slot), onSuccess: () => { toast.success('Your interview time is booked. Check your email for the details. You can also add it to your calendar below.'); return qc.invalidateQueries({ queryKey: ['schedule', token] }); }, onError: (err) => toast.error(err) });
  const o = q.data;
  return (
    <div className="auth-wrap">
      <div className="card" style={{ maxWidth: 520, width: '100%' }}>
        {q.isLoading && <Working>Opening your link…</Working>}
        {q.isError && <><h2>This link is not available</h2><p className="sub">It may be wrong or out of date. Reply to the email you received and we will help.</p></>}
        {o && o.status === 'scheduled' && <><h2>You are booked</h2><p className="sub">{o.roleTitle} · {o.round === 1 ? 'first' : 'second'} interview with {o.interviewer}</p><p style={{ fontSize: 18, fontWeight: 600 }}>{fullSlot(o.scheduledAt)}</p>{o.videoLink && <p><a className="link" href={o.videoLink} target="_blank" rel="noreferrer">Join interview</a></p>}<AddToCalendar offer={o} /><p className="note">You have got this. Take a deep breath, be yourself, and show us what you can do. We are rooting for you!</p></>}
        {o && o.status === 'awaiting_candidate' && (
          <>
            <h2>Choose a time, {o.candidateName.split(' ')[0]}</h2>
            <p className="sub">{o.roleTitle} · {o.round === 1 ? 'first' : 'second'} interview with {o.interviewer}</p>
            {choose.isError && <div className="err card flat" role="alert">{choose.error.message}</div>}
            {o.slots.length ? o.slots.map((s) => <button key={s} className="btn slotbtn" disabled={choose.isPending} onClick={() => choose.mutate(s)}>{fullSlot(s)}</button>)
              : <p className="sub">None of the times are still open. Reply to the email you received and we will find another.</p>}
          </>
        )}
        {o && !['scheduled', 'awaiting_candidate'].includes(o.status) && <><h2>This link is no longer open</h2><p className="sub">Reply to the email you received and we will help.</p></>}
      </div>
    </div>
  );
}
