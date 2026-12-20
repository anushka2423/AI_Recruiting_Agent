import { supabase } from '../../lib/supabase.js';

/**
 * Shortlisted people wait in the Approvals inbox. These helpers never throw: if the database does not know the
 * 'shortlist' approval type yet (migration 0013 not run), the app keeps working without the inbox entry.
 */
const warn = (what, error) => console.warn(`[approvals] shortlist approval ${what} skipped: ${String(error?.message || error).slice(0, 140)}`);

const summaryFor = (name, rank, score) => `${name} is shortlisted${rank ? ` (#${rank}${score != null ? `, score ${score}` : ''})` : ''}. Approve to book the first interview, or decline to move them back to Applied.`;

/** Put one shortlisted person in the inbox, unless they are already waiting there. */
export async function requestShortlistApproval({ applicationId, roleId, name, rank, score }) {
  try {
    const sb = supabase();
    const open = await sb.from('approvals').select('id').eq('type', 'shortlist').eq('status', 'pending').eq('application_id', applicationId).limit(1);
    if (open.error) return warn('lookup', open.error);
    if (open.data.length) return;
    const ins = await sb.from('approvals').insert({ type: 'shortlist', role_id: roleId, application_id: applicationId, summary: summaryFor(name, rank, score) });
    if (ins.error) warn('insert', ins.error);
  } catch (err) { warn('insert', err); }
}

/** The person left the shortlist (interview booked, moved, declined): their waiting approval is closed. */
export async function closeShortlistApprovals(applicationId, status, note) {
  try {
    const r = await supabase().from('approvals').update({ status, decided_at: new Date().toISOString(), note: note ?? null })
      .eq('type', 'shortlist').eq('status', 'pending').eq('application_id', applicationId);
    if (r.error) warn('close', r.error);
  } catch (err) { warn('close', err); }
}

/** Anyone shortlisted who never had an approval (shortlisted before this feature) gets one. Also closes entries for people who moved on. */
export async function syncShortlistApprovals() {
  try {
    const sb = supabase();
    const [apps, rows] = await Promise.all([
      sb.from('applications').select('id, role_id, shortlist_rank, screening, candidate:candidates(full_name)').eq('state', 'shortlisted'),
      sb.from('approvals').select('application_id, status').eq('type', 'shortlist'),
    ]);
    if (apps.error) return warn('sync', apps.error);
    if (rows.error) return warn('sync', rows.error);
    const seen = new Set(rows.data.map((r) => r.application_id));
    const missing = apps.data.filter((a) => !seen.has(a.id)).map((a) => ({
      type: 'shortlist', role_id: a.role_id, application_id: a.id, summary: summaryFor(a.candidate?.full_name || 'A candidate', a.shortlist_rank, a.screening?.score),
    }));
    if (missing.length) { const ins = await sb.from('approvals').insert(missing); if (ins.error) warn('sync insert', ins.error); }
    const shortlisted = new Set(apps.data.map((a) => a.id));
    const pending = await sb.from('approvals').select('id, application_id').eq('type', 'shortlist').eq('status', 'pending');
    const stale = (pending.data || []).filter((p) => !shortlisted.has(p.application_id)).map((p) => p.id);
    if (stale.length) await sb.from('approvals').update({ status: 'rejected', decided_at: new Date().toISOString(), note: 'No longer shortlisted' }).in('id', stale);
  } catch (err) { warn('sync', err); }
}
