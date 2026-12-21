import { closeShortlistApprovals } from '../approvals/shortlistApproval.js';
import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { supabase } from '../../lib/supabase.js';
import { safeFilename } from '../../utils/names.js';
import { documentText } from '../../utils/documentText.js';
import { sendMail } from '../../lib/mailer.js';
import { jdPdf } from '../../utils/jdPdf.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { proposeSlots, overlaps, slotText, SLOT_MIN } from '../../domain/slots.js';
import { busyTimes, createTeamsEvent } from '../../lib/calendar.js';
import { isRestricted } from '../../domain/access.js';
import { decideInterview } from '../../agents/interviewDecider/index.js';
import { logEvent } from '../audit/audit.service.js';
import { assertNotPaused } from '../settings/settings.service.js';
import { renderMail, SIGNATURE } from '../../domain/mailTemplates.js';
import { interviewIcs } from '../../domain/ics.js';
import { declineApplication, getApplication, moveApplication } from '../applications/applications.service.js';

const REQUIRED_STATE = { 1: 'shortlisted', 2: 'advanced' };
/** Where a person can be booked from. The first interview can also be booked straight from Applied. */
const BOOKABLE_FROM = { 1: ['shortlisted', 'applied'], 2: ['advanced'] };
const NEXT_STATE = { 1: 'round1_scheduled', 2: 'round2_scheduled' };
const OPEN = ['awaiting_interviewer', 'awaiting_candidate', 'scheduled'];
const ROUND = { 1: 'first', 2: 'second' };
const TZ = Number(process.env.INTERVIEW_TZ_OFFSET_MIN ?? 330); // minutes ahead of UTC; default India

const siteUrl = () => env.CLIENT_ORIGIN.split(',')[0].replace(/\/$/, '');
const companyName = () => env.COMPANY_NAME || 'our company';
export const slotLink = (token) => `${siteUrl()}/schedule/${token}`;

const getInterview = async (id) => {
  const i = unwrap(await supabase().from('interviews').select('*').eq('id', id).maybeSingle());
  if (!i) throw notFound('Interview');
  return i;
};

/** Interviewers can act only on their own interviews. Admins can act on any. */
function assertMine(user, interview) {
  if (user.isAdmin) return;
  if (user.role === 'interviewer' && interview.interviewer_id !== user.id) throw new AppError(403, 'not_assigned', 'This is not one of your interviews.');
}

const DAY = 86_400_000;

/**
 * Everything that makes an interviewer busy: interviews already scheduled here plus their Microsoft 365 calendar.
 * If the calendar cannot be read the app carries on with what it knows; the interviewer still reviews the times.
 */
async function futureBusy(interviewerId, email) {
  const busy = unwrap(await supabase().from('interviews').select('scheduled_at').eq('interviewer_id', interviewerId).eq('status', 'scheduled').gte('scheduled_at', new Date().toISOString()))
    .map((r) => r.scheduled_at);
  let calendar = { configured: false, ok: true };
  if (email) {
    try {
      const c = await busyTimes(email, new Date(), new Date(Date.now() + 30 * DAY));
      busy.push(...c.busy);
      calendar = { configured: c.configured, ok: true };
    } catch (err) {
      console.warn(`Calendar check skipped for ${email}: ${err.message}`);
      calendar = { configured: true, ok: false, error: err.message };
    }
  }
  return { busy, calendar };
}

const interviewerEmail = async (id) => unwrap(await supabase().from('profiles').select('email').eq('id', id).maybeSingle())?.email ?? null;

async function mailInterviewer(to, interviewer, candidate, roleTitle, round, slots, why) {
  if (!to) return { sent: false, reason: 'The interviewer has no email address.' };
  const list = slots.map((x, n) => `  ${n + 1}. ${slotText(x, TZ)}`).join('\n');
  const m = renderMail('interviewer_request', round, {
    interviewer_first: interviewer.split(' ')[0], candidate, role: roleTitle, round: ROUND[round], minutes: SLOT_MIN, slots: list, app_link: `${siteUrl()}/interviews`, company: companyName(),
  });
  // When the earlier times were taken by someone else, say so first.
  const text = why === 'retime' ? `${m.text}\n\n(Note: the times offered earlier were taken by another candidate, so these are new ones.)` : m.text;
  return sendMail({ to, subject: why === 'retime' ? `New times needed · ${candidate} · ${roleTitle}` : m.subject, text });
}

// ---------- 1. the team asks for an interview: slots are proposed automatically ----------

export async function requestInterview(user, applicationId, { round, interviewerId }) {
  await assertNotPaused();
  const a = await getApplication(applicationId);
  const person = unwrap(await supabase().from('profiles').select('id, full_name, email, active, interview_levels').eq('id', interviewerId).maybeSingle());
  // HR can pick any active interviewer for a role (one person may take both rounds), so the role's own choice is always allowed.
  const role = unwrap(await supabase().from('roles').select('*').eq('id', a.role_id).maybeSingle());
  const chosenForRole = [role?.interviewer1_id, role?.interviewer2_id].includes(interviewerId);
  if (!person || !person.active || !(person.interview_levels.includes(round) || chosenForRole)) {
    throw new AppError(400, 'bad_interviewer', `That person cannot take ${ROUND[round]} interviews. Pick someone from the list.`);
  }
  if (!BOOKABLE_FROM[round].includes(a.state)) {
    throw new AppError(409, 'invalid_transition', round === 1 ? 'Only applied or shortlisted candidates can be booked for a first interview.' : 'Only candidates who moved ahead can be booked for a second interview.');
  }
  if ((a.interviews || []).some((i) => i.round === round && OPEN.includes(i.status))) {
    throw new AppError(409, 'already_booked', 'This interview is already being arranged.');
  }
  const { busy, calendar } = await futureBusy(person.id, person.email);
  const slots = proposeSlots({ busy, tzOffsetMin: TZ });
  if (!slots.length) throw new AppError(409, 'no_slots', 'No free times were found for that interviewer in the next two weeks.');
  const sb = supabase();
  const interview = unwrap(await sb.from('interviews').insert({
    application_id: applicationId, round, interviewer: person.full_name, interviewer_id: person.id,
    status: 'awaiting_interviewer', proposed_slots: slots, requested_by: user.label, scheduled_at: null,
  }).select().single());
  unwrap(await sb.from('applications').update({ state: NEXT_STATE[round], manual: true, shortlist_rank: null }).eq('id', applicationId));
  await closeShortlistApprovals(applicationId, 'approved', 'First interview requested');
  await logEvent(user, {
    action: `Asked ${person.full_name} to approve times for the ${ROUND[round]} interview with ${a.candidate.full_name}`,
    reason: 'Times were proposed automatically', entityType: 'application', entityId: applicationId, roleId: a.role_id,
    details: { round, interviewId: interview.id, slots, calendarChecked: calendar.configured && calendar.ok },
  });
  const mail = await mailInterviewer(person.email, person.full_name, a.candidate.full_name, a.role.title, round, slots, 'new');
  return { ...interview, interviewerEmailed: mail.sent, emailNote: mail.sent ? '' : mail.reason, calendarNote: calendar.ok ? '' : `Their calendar could not be read (${calendar.error}). Times were picked without it.` };
}

// ---------- 2. the interviewer approves (or declines) the times; then the candidate is sent them ----------

export async function respondToRequest(user, interviewId, { approve, slots }) {
  await assertNotPaused();
  const interview = await getInterview(interviewId);
  assertMine(user, interview);
  if (interview.status !== 'awaiting_interviewer') throw new AppError(409, 'not_waiting', 'This request has already been answered.');
  const a = await getApplication(interview.application_id);
  const sb = supabase();

  if (!approve) {
    unwrap(await sb.from('interviews').update({ status: 'cancelled' }).eq('id', interviewId));
    unwrap(await sb.from('applications').update({ state: REQUIRED_STATE[interview.round] }).eq('id', a.id));
    await logEvent(user, { action: `${interview.interviewer} declined the ${ROUND[interview.round]} interview times for ${a.candidate.full_name}`, reason: 'Pick another interviewer', entityType: 'application', entityId: a.id, roleId: a.role_id });
    return { interview: await getInterview(interviewId), declined: true };
  }

  // The interviewer may keep, change or replace any of the proposed times with any time or day they like.
  const chosen = [...new Set((slots?.length ? slots : interview.proposed_slots).map((x) => new Date(x).toISOString()))].sort();
  if (chosen.some((x) => new Date(x).getTime() <= Date.now())) throw new AppError(400, 'slot_in_past', 'Every time must be in the future.');
  if (chosen.length > 5) throw new AppError(400, 'too_many_slots', 'Offer at most five times.');
  if (chosen.some((x, n) => n && new Date(x) - new Date(chosen[n - 1]) < SLOT_MIN * 60_000)) throw new AppError(400, 'slots_overlap', `Times must be at least ${SLOT_MIN} minutes apart.`);
  const { busy, calendar } = await futureBusy(interview.interviewer_id, await interviewerEmail(interview.interviewer_id));
  const clash = chosen.find((x) => overlaps(x, busy));
  if (clash) throw new AppError(409, 'slot_busy', `You are busy at ${slotText(clash, TZ)}. Pick another time.`);
  if (!calendar.ok) console.warn(`Approving without a calendar check: ${calendar.error}`);
  const token = randomBytes(24).toString('base64url');
  const link = slotLink(token);
  unwrap(await sb.from('interviews').update({ status: 'awaiting_candidate', proposed_slots: chosen, slot_token: token, slots_sent_at: new Date().toISOString() }).eq('id', interviewId));

  const draft = renderMail('invite', interview.round, {
    first: a.candidate.full_name.split(' ')[0], candidate: a.candidate.full_name, role: a.role.title, round: ROUND[interview.round], interviewer: interview.interviewer, link, minutes: SLOT_MIN, company: companyName(),
  });
  draft.body = draft.text;
  delete draft.text;
  const message = unwrap(await sb.from('messages').insert({ application_id: a.id, kind: 'interview_slots', ...draft, status: 'approved', approved_at: new Date().toISOString() }).select().single());
  let emailed = false;
  let reason = a.candidate.email ? '' : 'The candidate has no email address yet.';
  if (a.candidate.email) {
    const r = await sendMail({ to: a.candidate.email, subject: draft.subject, text: draft.body });
    emailed = r.sent;
    reason = r.reason || '';
    if (emailed) unwrap(await sb.from('messages').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', message.id));
  }
  await logEvent(user, {
    action: `${interview.interviewer} approved ${chosen.length} time${chosen.length > 1 ? 's' : ''} for ${a.candidate.full_name}; ${emailed ? 'sent to the candidate by email' : 'the link is ready to share'}`,
    reason: emailed ? 'Interviewer approved' : `Interviewer approved. ${reason}`, entityType: 'application', entityId: a.id, roleId: a.role_id, details: { interviewId, emailed },
  });
  return { interview: await getInterview(interviewId), link, emailed, emailNote: emailed ? '' : reason };
}

// ---------- 3. the candidate picks one (open page, secret link) ----------

async function byToken(token) {
  const i = unwrap(await supabase().from('interviews').select('*, application:applications(id, role_id, candidate:candidates(full_name, email), role:roles(title, team, level))').eq('slot_token', token).maybeSingle());
  if (!i) throw notFound('Interview link');
  return i;
}

export async function getSlotOffer(token) {
  const i = await byToken(token);
  return {
    candidateName: i.application.candidate.full_name, roleTitle: i.application.role.title, round: i.round, interviewer: i.interviewer,
    status: i.status, scheduledAt: i.scheduled_at, minutes: SLOT_MIN, videoLink: i.status === 'scheduled' ? i.video_link : null,
    slots: i.status === 'awaiting_candidate' ? i.proposed_slots.filter((s) => new Date(s).getTime() > Date.now()) : [],
  };
}

export async function chooseSlot(token, slot) {
  const i = await byToken(token);
  if (i.status !== 'awaiting_candidate') throw new AppError(409, 'not_open', i.status === 'scheduled' ? 'You have already chosen a time.' : 'This link is no longer open.');
  if (!i.proposed_slots.includes(slot) || new Date(slot).getTime() <= Date.now()) throw new AppError(400, 'bad_slot', 'Please choose one of the times shown.');
  const email = await interviewerEmail(i.interviewer_id);
  if (overlaps(slot, (await futureBusy(i.interviewer_id, email)).busy)) throw new AppError(409, 'slot_taken', 'That time was just taken. Please choose another.');
  const sb = supabase();
  const won = unwrap(await sb.from('interviews').update({ status: 'scheduled', scheduled_at: slot }).eq('id', i.id).eq('status', 'awaiting_candidate').select('id'));
  if (!won.length) throw new AppError(409, 'not_open', 'This link is no longer open.');
  const name = i.application.candidate.full_name;

  // Create the Teams meeting for the time the candidate chose. It goes on the interviewer's calendar as busy.
  // The booking stands even if Microsoft cannot be reached; then the team is told the link is still to be shared.
  let locked = false;
  let calendarNote = '';
  let joinUrl = null;
  const round = ROUND[i.round];
  const title = i.application.role.title;
  try {
    const end = new Date(new Date(slot).getTime() + SLOT_MIN * 60_000).toISOString();
    const ev = await createTeamsEvent(email, {
      subject: `Interview: ${name} · ${title} (${round} round)`, start: slot, end,
      body: `${round} interview with ${name} for ${title}.`,
    });
    if (ev.id) {
      locked = true;
      joinUrl = ev.joinUrl;
      unwrap(await sb.from('interviews').update({ calendar_event_id: ev.id, video_link: ev.joinUrl }).eq('id', i.id));
    } else calendarNote = 'Microsoft 365 is not set up, so no Teams meeting was created.';
  } catch (err) {
    calendarNote = err.message;
    console.warn(`Could not create the Teams meeting for ${slot} on ${email}'s calendar: ${err.message}`);
  }
  // The meeting link goes to both people.
  const when = slotText(slot, TZ);
  const joinLine = joinUrl ? `Join on Microsoft Teams:\n${joinUrl}` : 'The Microsoft Teams link could not be created yet. The hiring team will send it to you.';
  // The approved job description goes to the candidate as a PDF. A failure here never blocks the booking.
  let jd = null;
  try {
    const [v] = unwrap(await sb.from('jd_versions').select('body').eq('role_id', i.application.role_id).eq('status', 'approved').order('version', { ascending: false }).limit(1));
    if (v?.body) jd = await jdPdf(i.application.role, v.body);
  } catch (err) { console.warn(`Could not build the job description PDF: ${err.message}`); }
  const mails = [];
  const vars = { candidate: name, first: name.split(' ')[0], role: title, round, interviewer: i.interviewer, interviewer_first: i.interviewer.split(' ')[0], when, join: joinLine, minutes: SLOT_MIN, company: companyName() };
  if (i.application.candidate.email) {
    const m = renderMail('booked', i.round, vars);
    // An .ics file goes with the email so the interview can be added to any calendar in one click.
    const ics = interviewIcs({ uid: i.id, title: `Interview: ${title}`, start: slot, minutes: SLOT_MIN, location: joinUrl || '', description: `${round} interview for ${title} with ${i.interviewer}.${joinUrl ? `\nJoin on Microsoft Teams: ${joinUrl}` : ''}` });
    const attachments = [{ name: 'interview.ics', buffer: Buffer.from(ics), contentType: 'text/calendar' }, ...(jd ? [{ name: jd.name, buffer: jd.buffer, contentType: 'application/pdf' }] : [])];
    mails.push(sendMail({ to: i.application.candidate.email, subject: m.subject, text: m.text, attachments }));
  }
  if (email) {
    const m = renderMail('interviewer_booked', i.round, vars);
    mails.push(sendMail({ to: email, subject: m.subject, text: m.text }));
  }
  const sent = await Promise.all(mails);
  const mailNote = sent.find((r) => !r.sent)?.reason || '';
  const taken = await releaseClashes(i, slot);
  await logEvent({ label: `${name} (candidate)` }, {
    action: `${name} chose ${new Date(slot).toISOString()} for the ${ROUND[i.round]} interview`, reason: 'Chosen from the times the interviewer approved',
    entityType: 'application', entityId: i.application.id, roleId: i.application.role_id,
    details: { interviewId: i.id, slot, lockedOnCalendar: locked, calendarError: calendarNote || undefined, mailError: mailNote || undefined, releasedFromOthers: taken },
  });
  return { scheduledAt: slot, videoLink: joinUrl };
}

/**
 * Once a time is taken, it must not stay on offer to anyone else who has it: other interviews of the same
 * interviewer that were sent (or are waiting to be sent) a time overlapping it lose that time. When one is left with
 * nothing, the interviewer is asked to approve fresh times. Returns how many interviews were changed.
 */
async function releaseClashes(taken, slot) {
  const sb = supabase();
  const others = unwrap(await sb.from('interviews').select('*, application:applications(candidate:candidates(full_name), role:roles(title))')
    .eq('interviewer_id', taken.interviewer_id).in('status', ['awaiting_interviewer', 'awaiting_candidate']).neq('id', taken.id));
  const email = await interviewerEmail(taken.interviewer_id);
  let changed = 0;
  for (const o of others) {
    const keep = o.proposed_slots.filter((x) => !overlaps(x, [slot]));
    if (keep.length === o.proposed_slots.length) continue;
    changed++;
    if (keep.length) {
      unwrap(await sb.from('interviews').update({ proposed_slots: keep }).eq('id', o.id));
      continue;
    }
    const { busy } = await futureBusy(o.interviewer_id, email);
    const fresh = proposeSlots({ busy, tzOffsetMin: TZ });
    unwrap(await sb.from('interviews').update({ proposed_slots: fresh, status: 'awaiting_interviewer', slot_token: null, slots_sent_at: null }).eq('id', o.id));
    await mailInterviewer(email, o.interviewer, o.application.candidate.full_name, o.application.role.title, o.round, fresh, 'retime');
  }
  return changed;
}

// ---------- 4. AI reads the transcript and recommends ----------

const deciding = new Set(); // interviews the AI is working on right now

async function storeTranscript(sb, a, interviewId, file) {
  const path = `${a.role_id}/${a.id}/writeup-${interviewId}-${safeFilename(file.originalname)}`;
  const up = await sb.storage.from(env.RESUME_BUCKET).upload(path, file.buffer, { contentType: file.mimetype, upsert: true });
  if (up.error) throw new AppError(500, 'storage_error', up.error.message);
  return { filename: file.originalname, path };
}

export async function jobDescriptionText(roleId) {
  const rows = unwrap(await supabase().from('jd_versions').select('body, status, version').eq('role_id', roleId).order('version', { ascending: false }));
  const v = rows.find((r) => r.status === 'approved') || rows[0];
  if (!v) throw new AppError(409, 'no_jd', 'This role has no job description to judge against.');
  const role = unwrap(await supabase().from('roles').select('title, must_haves').eq('id', roleId).single());
  return `Role: ${role.title}\nMust-haves: ${role.must_haves || ''}\n\n${JSON.stringify(v.body, null, 1)}`;
}

export async function aiDecide(user, interviewId, file, deps = {}) {
  await assertNotPaused();
  const interview = await getInterview(interviewId);
  assertMine(user, interview);
  if (interview.status !== 'scheduled') throw new AppError(409, 'not_ready', interview.status === 'completed' ? 'Feedback was already submitted.' : 'The interview has not been scheduled yet.');
  if (deciding.has(interviewId)) throw new AppError(409, 'busy', 'The AI is already reading this interview.');
  deciding.add(interviewId);
  try {
    const a = await getApplication(interview.application_id);
    const sb = supabase();
    let transcript = interview.ai_decision?.transcript;
    let text;
    if (file) {
      text = await documentText(file.buffer, file.originalname);
      transcript = await storeTranscript(sb, a, interviewId, file);
    } else if (transcript?.path) {
      const { data, error } = await sb.storage.from(env.RESUME_BUCKET).download(transcript.path);
      if (error || !data) throw new AppError(500, 'storage_error', 'The saved transcript could not be read.');
      text = await documentText(Buffer.from(await data.arrayBuffer()), transcript.filename);
    } else {
      throw new AppError(400, 'transcript_required', 'Attach the call write-up first. The AI reads it.');
    }
    if (String(text).trim().length < 200) throw new AppError(422, 'transcript_unreadable', 'The AI could not read enough text in that file (a scan or a very short note). Upload a TXT, text PDF or Word file.');
    const result = await decideInterview({ jobDescription: await jobDescriptionText(a.role_id), transcript: text, round: interview.round }, deps);
    const ai = { ...result, at: new Date().toISOString(), transcript };
    unwrap(await sb.from('interviews').update({ ai_decision: ai }).eq('id', interviewId));
    await logEvent(user, {
      agent: { label: 'Interview AI' }, action: `AI read the interview transcript for ${a.candidate.full_name} and recommends ${result.decision === 'advance' ? 'move ahead' : 'do not move ahead'}`,
      reason: result.reasoning.slice(0, 300), entityType: 'application', entityId: a.id, roleId: a.role_id, details: { interviewId },
    });
    return { aiDecision: ai };
  } finally {
    deciding.delete(interviewId);
  }
}

// ---------- 5. feedback and the decision ----------

/**
 * Who decided: the interviewer on their own ("interviewer"), the AI ("ai"), or a person who changed the AI's
 * answer ("human"). Worked out here from what is stored, never taken from the browser.
 */
export function decisionSource(user, aiDecision, recommendation) {
  if (aiDecision) return aiDecision.decision === recommendation ? 'ai' : 'human';
  return user.role === 'interviewer' ? 'interviewer' : 'human';
}

/** "Move ahead" always goes for approval. "Do not move ahead" is final at once, unless the AI was involved. */
/** The second interview's decision is final at once. After the first, the AI's answers and any "move ahead" wait for approval. */
export const needsApproval = (aiDecision, recommendation, round = 1) => round === 1 && (!!aiDecision || recommendation === 'advance');

export async function submitScorecard(user, interviewId, scorecard, file) {
  await assertNotPaused();
  const sb = supabase();
  const interview = await getInterview(interviewId);
  assertMine(user, interview);
  if (interview.status === 'completed') throw new AppError(409, 'already_done', 'Feedback was already submitted for this interview.');
  if (interview.status !== 'scheduled') throw new AppError(409, 'not_ready', interview.status === 'cancelled' ? 'This interview was cancelled.' : 'The candidate has not chosen a time yet.');
  const a = await getApplication(interview.application_id);
  const ai = interview.ai_decision;
  if (!file && !ai?.transcript) throw new AppError(400, 'transcript_required', 'Attach the call write-up file. It is needed to review the feedback.');
  const transcript = file ? await storeTranscript(sb, a, interviewId, file) : ai.transcript;
  const by = decisionSource(user, ai, scorecard.recommendation);
  const approval = needsApproval(ai, scorecard.recommendation, interview.round);
  const now = new Date().toISOString();
  const full = { ...scorecard, transcript, transcriptFilename: transcript.filename };
  unwrap(await sb.from('interviews').update({
    scorecard: full, status: 'completed', decision: scorecard.recommendation, decision_by: by,
    decision_reasoning: ai ? ai.reasoning : (scorecard.notes || null),
    decision_status: approval ? 'submitted' : 'approved', decided_at: approval ? null : now,
  }).eq('id', interviewId));
  if (interview.round === 1 && a.state === 'round1_scheduled') unwrap(await sb.from('applications').update({ state: 'round1_done' }).eq('id', a.id));

  const verdict = scorecard.recommendation === 'advance' ? 'move ahead' : 'do not move ahead';
  const who = { interviewer: 'the interviewer', ai: 'the AI', human: 'a person (changed the AI answer)' }[by];
  await logEvent(user, {
    action: `Recorded interview feedback for ${a.candidate.full_name}: ${verdict}, decided by ${who}`, reason: 'Interviewer feedback',
    entityType: 'application', entityId: a.id, roleId: a.role_id, details: { interviewId, recommendation: scorecard.recommendation, decidedBy: by },
  });
  if (approval) {
    unwrap(await sb.from('approvals').insert({
      type: 'interview_decision', role_id: a.role_id, application_id: a.id, interview_id: interviewId,
      summary: `${a.candidate.full_name}: ${verdict} after the ${ROUND[interview.round]} interview (decided by ${by === 'ai' ? 'AI' : by === 'human' ? 'a person, after the AI' : 'the interviewer'}).`,
    }));
  } else if (scorecard.recommendation === 'advance') {
    // Second interview: no approval step. The candidate goes straight to the offer stage.
    if (a.state === 'round2_scheduled') await moveApplication(user, a.id, 'handed_to_humans', `Moved ahead after the second interview (${who})`);
  } else {
    await declineApplication(user, a.id, 'The interviewer decided not to move ahead');
  }
  return { interview: await getInterview(interviewId), sentForApproval: approval };
}

/** Short-lived link to read the call write-up of an interview. */
export async function transcriptUrl(user, interviewId) {
  const interview = await getInterview(interviewId);
  assertMine(user, interview);
  const t = interview.scorecard?.transcript || interview.ai_decision?.transcript;
  if (!t?.path) throw notFound('Call write-up');
  const { data, error } = await supabase().storage.from(env.RESUME_BUCKET).createSignedUrl(t.path, 300);
  if (error) throw new AppError(500, 'storage_error', error.message);
  return { url: data.signedUrl, filename: t.filename, expiresInSeconds: 300 };
}

/** The week view uses `from`/`to`; `pending` lists requests still being arranged. Restricted interviewers get only theirs. */
export async function listInterviews({ from, to, pending } = {}, user) {
  let q = supabase().from('interviews')
    .select('*, application:applications(id, state, role:roles(id, title), candidate:candidates(full_name))')
    .neq('status', 'cancelled');
  if (isRestricted(user) || (user?.role === 'interviewer' && pending)) q = q.eq('interviewer_id', user.id);
  if (pending) return unwrap(await q.in('status', ['awaiting_interviewer', 'awaiting_candidate']).order('created_at', { ascending: false }));
  q = q.not('scheduled_at', 'is', null).order('scheduled_at');
  if (from) q = q.gte('scheduled_at', from);
  if (to) q = q.lt('scheduled_at', to);
  return unwrap(await q);
}
