import { env } from '../../config/env.js';
import { supabase } from '../../lib/supabase.js';
import { safeFilename } from '../../utils/names.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { logEvent } from '../audit/audit.service.js';
import { assertNotPaused } from '../settings/settings.service.js';
import { getApplication } from '../applications/applications.service.js';

const REQUIRED_STATE = { 1: 'shortlisted', 2: 'advanced' };
const NEXT_STATE = { 1: 'round1_scheduled', 2: 'round2_scheduled' };

/** A person records an interview they have arranged. The app does not read calendars or send invites yet. */
export async function scheduleInterview(user, applicationId, { round, interviewerId, scheduledAt, videoLink }) {
  await assertNotPaused();
  // The interviewer must be an active team member who is set up for this round.
  const person = unwrap(await supabase().from('profiles').select('id, full_name, active, interview_levels').eq('id', interviewerId).maybeSingle());
  if (!person || !person.active || !person.interview_levels.includes(round)) {
    throw new AppError(400, 'bad_interviewer', `That person cannot take ${round === 1 ? 'first' : 'second'} interviews. Pick someone from the list.`);
  }
  const interviewer = person.full_name;
  const a = await getApplication(applicationId);
  if (a.state !== REQUIRED_STATE[round]) {
    throw new AppError(409, 'invalid_transition', round === 1 ? 'Only shortlisted candidates can be booked for a first interview.' : 'Only candidates who moved ahead can be booked for a second interview.');
  }
  const sb = supabase();
  const interview = unwrap(await sb.from('interviews').insert({
    application_id: applicationId, round, interviewer, interviewer_id: person.id, scheduled_at: scheduledAt, video_link: videoLink ?? null,
  }).select().single());
  unwrap(await sb.from('applications').update({ state: NEXT_STATE[round] }).eq('id', applicationId));
  await logEvent(user, {
    action: `Booked ${round === 1 ? 'first' : 'second'} interview for ${a.candidate.full_name} with ${interviewer}`,
    reason: 'You confirmed', entityType: 'application', entityId: applicationId, roleId: a.role_id,
    details: { round, scheduledAt, interviewId: interview.id },
  });
  return interview;
}

/** Interviewer feedback. A round 1 scorecard moves the candidate to "first interview done". */
export async function submitScorecard(user, interviewId, scorecard, file) {
  const sb = supabase();
  const interview = unwrap(await sb.from('interviews').select('*').eq('id', interviewId).maybeSingle());
  if (!interview) throw notFound('Interview');
  if (interview.status === 'cancelled') throw new AppError(409, 'cancelled', 'This interview was cancelled.');
  const a = await getApplication(interview.application_id);
  if (!file) throw new AppError(400, 'transcript_required', 'Attach the call write-up file. It is needed to review the feedback.');
  // The call write-up is kept next to the resume so the person deciding can read it.
  const path = `${a.role_id}/${a.id}/writeup-${interviewId}-${safeFilename(file.originalname)}`;
  const up = await sb.storage.from(env.RESUME_BUCKET).upload(path, file.buffer, { contentType: file.mimetype, upsert: true });
  if (up.error) throw new AppError(500, 'storage_error', up.error.message);
  scorecard = { ...scorecard, transcript: { filename: file.originalname, path }, transcriptFilename: file.originalname };
  unwrap(await sb.from('interviews').update({ scorecard, status: 'completed' }).eq('id', interviewId));
  if (interview.round === 1 && a.state === 'round1_scheduled') {
    unwrap(await sb.from('applications').update({ state: 'round1_done' }).eq('id', a.id));
  }
  await logEvent(user, {
    action: `Recorded interview feedback for ${a.candidate.full_name}`, reason: 'Interviewer feedback',
    entityType: 'application', entityId: a.id, roleId: a.role_id, details: { interviewId, recommendation: scorecard.recommendation },
  });
  return unwrap(await sb.from('interviews').select('*').eq('id', interviewId).single());
}

/** Short-lived link to read the call write-up of an interview. */
export async function transcriptUrl(interviewId) {
  const interview = unwrap(await supabase().from('interviews').select('scorecard').eq('id', interviewId).maybeSingle());
  const t = interview?.scorecard?.transcript;
  if (!t?.path) throw notFound('Call write-up');
  const { data, error } = await supabase().storage.from(env.RESUME_BUCKET).createSignedUrl(t.path, 300);
  if (error) throw new AppError(500, 'storage_error', error.message);
  return { url: data.signedUrl, filename: t.filename, expiresInSeconds: 300 };
}

export async function listInterviews({ from, to } = {}) {
  let q = supabase().from('interviews')
    .select('*, application:applications(id, state, role:roles(id, title), candidate:candidates(full_name))')
    .neq('status', 'cancelled').order('scheduled_at');
  if (from) q = q.gte('scheduled_at', from);
  if (to) q = q.lt('scheduled_at', to);
  return unwrap(await q);
}
