import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { supabase } from '../../lib/supabase.js';
import { AppError, notFound, unwrap } from '../../lib/errors.js';
import { safeFilename } from '../../utils/names.js';
import { logEvent } from '../audit/audit.service.js';
import { checkAnswers, readQuestions } from '../../domain/questions.js';
import { triggerShortlisting } from '../shortlist/shortlist.service.js';
import { experienceText } from '../../domain/levels.js';

const NOT_OPEN = () => notFound('This job');
const CLOSED = () => new AppError(409, 'applications_closed', 'This role is closed and is no longer taking applications.');

/** Only an open, un-paused role is public. Anything else looks the same as a role that does not exist. */
async function openRole(roleId) {
  const role = unwrap(await supabase().from('roles').select('id, title, team, level, location, status, paused, experience_min, experience_max, screening_questions, application_cap, applications_closed_at, intake_from').eq('id', roleId).maybeSingle());
  if (!role || role.status !== 'open' || role.paused) throw NOT_OPEN();
  return role;
}

/** How many applications count toward the cap in the current intake round. */
export async function roundCount(roleId, intakeFrom) {
  let q = supabase().from('applications').select('id', { count: 'exact', head: true }).eq('role_id', roleId);
  if (intakeFrom) q = q.gte('created_at', intakeFrom);
  const { count, error } = await q;
  if (error) throw error;
  return count ?? 0;
}

/** Marks the role closed once the round is full. Returns true if the role is (now) closed. */
async function closeIfFull(role, intakeFrom = role.intake_from) {
  if (role.applications_closed_at) return true;
  if ((await roundCount(role.id, intakeFrom)) < role.application_cap) return false;
  await supabase().from('roles').update({ applications_closed_at: new Date().toISOString() }).eq('id', role.id).is('applications_closed_at', null);
  return true;
}

/** What a visitor may see: the role's basics and the approved job description. Nothing internal. */
export async function getPublicJob(roleId) {
  const role = await openRole(roleId);
  const [jd] = unwrap(await supabase().from('jd_versions').select('body').eq('role_id', roleId).eq('status', 'approved').order('version', { ascending: false }).limit(1));
  if (!jd) throw NOT_OPEN();
  const b = jd.body || {};
  return {
    closed: await closeIfFull(role),
    id: role.id, title: role.title, branch: role.team, level: role.level, location: role.location,
    experience: experienceText(role.experience_min, role.experience_max),
    questions: readQuestions(role.screening_questions ?? []),
    company: env.COMPANY_NAME || null,
    description: {
      headline: b.headline ?? role.title, tagline: b.tagline ?? '', introTitle: b.introTitle ?? '', intro: b.intro ?? [],
      responsibilities: b.responsibilities ?? [], mustHaves: b.mustHaves ?? [], goodToHave: b.goodToHave ?? [], mindset: b.mindset ?? null,
    },
  };
}

// First bytes of the allowed file types, so a renamed file is not accepted.
const SIGNATURES = [
  Buffer.from('%PDF'), // .pdf
  Buffer.from([0x50, 0x4b, 0x03, 0x04]), // .docx (zip)
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), // .doc (OLE2)
];
export const looksLikeResume = (buf) => SIGNATURES.some((s) => buf.length >= s.length && buf.subarray(0, s.length).equals(s));

export async function applyToJob(roleId, { fullName, email, phone, coverNote, answers, source }, file) {
  const role = await openRole(roleId);
  if (await closeIfFull(role)) throw CLOSED();
  const stored = checkAnswers(role.screening_questions ?? [], answers);
  if (!looksLikeResume(file.buffer)) throw new AppError(400, 'bad_file_type', 'Please upload your resume as a PDF or Word file.');
  const sb = supabase();

  const dup = unwrap(await sb.from('applications').select('id, candidate:candidates!inner(email)').eq('role_id', roleId).eq('candidate.email', email).limit(1));
  if (dup.length) throw new AppError(409, 'already_applied', 'You have already applied for this job. We will be in touch.');

  const applicationId = randomUUID();
  const path = `${roleId}/${applicationId}/${safeFilename(file.originalname)}`;
  let candidateId;
  try {
    const candidate = unwrap(await sb.from('candidates').insert({
      full_name: fullName, email, phone: phone || null, source_channel: source === 'linkedin' ? 'LinkedIn' : 'Careers page', consent_at: new Date().toISOString(),
    }).select('id').single());
    candidateId = candidate.id;
    const up = await sb.storage.from(env.RESUME_BUCKET).upload(path, file.buffer, { contentType: file.mimetype, upsert: false });
    if (up.error) throw new AppError(500, 'storage_error', 'We could not save your resume. Please try again.');
    unwrap(await sb.from('applications').insert({
      id: applicationId, role_id: roleId, candidate_id: candidateId, resume_path: path, resume_filename: file.originalname,
      resume_size_kb: Math.max(1, Math.round(file.size / 1024)), cover_note: coverNote || null, answers: stored,
    }));
  } catch (err) {
    if (candidateId) await sb.from('candidates').delete().eq('id', candidateId);
    throw err;
  }
  // That may have been the last place: close the role so the next visitor sees it is closed.
  if (await closeIfFull(role)) {
    await logEvent(null, { action: `${role.title} reached ${role.application_cap} applications and was closed to new applications`, reason: 'Application limit reached', entityType: 'role', entityId: roleId, roleId });
  }
  await logEvent(null, {
    action: `${fullName} applied for ${role.title} on the careers page${source === 'linkedin' ? ' (from LinkedIn)' : ''}`, reason: 'Candidate applied', entityType: 'application',
    entityId: applicationId, roleId, details: { source: source === 'linkedin' ? 'LinkedIn' : 'Careers page' },
  });
  triggerShortlisting(roleId);
  return { applied: true, title: role.title };
}
