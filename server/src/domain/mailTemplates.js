/**
 * The emails the app sends. One fixed wording per email (written by HR); the interview emails have a separate
 * version for Interview 1 and Interview 2. Plain text, so it looks the same everywhere.
 *
 * Placeholders (written {like_this}) are filled in when an email is sent:
 *   {first} candidate's first name   {candidate} candidate full name   {role} job title   {company} company name
 *   {interviewer} interviewer name   {interviewer_first} interviewer first name   {minutes} interview length
 *   {link} time-choosing link   {when} interview date and time   {join} Teams meeting line
 *   {slots} suggested times   {app_link} link to approve times   {sign} HR name and designation
 */

export const SIGNATURE = 'Lead - People Strategy & Operations\nPARAS SHARMA';

const T = (subject, body) => ({ subject, body });

export const TEMPLATES = {
  // Sent straight away when a candidate is declined (same wording for every round).
  rejection: T('Update on your application – {role} | {company}', `Hi {first},

Thank you for taking the time to speak with us about the {role} opportunity at {company}.

After careful consideration, we've decided not to proceed with your application at this time.

We appreciate your interest in {company} and the time you invested throughout the interview process.

We wish you the very best in your future endeavours.

Regards,
{sign}`),

  // To the candidate: choose a time.
  invite: {
    1: T('Interview Invitation – {role} | {company}', `Hi {first},

Thank you for your interest in the {role} position at {company}.

We'd like to schedule an initial conversation with {interviewer} as the next step in the selection process.

Interview details
- Duration: {minutes} minutes
- Format: Online interview

Please use the link below to select a suitable time:
Schedule your interview: {link}

Once you've selected a slot, we'll share a calendar invitation with the meeting details.

Regards,
{sign}`),
    2: T("Congratulations! You've progressed to the next round | {role} at {company}", `Hi {first},

Congratulations on successfully progressing through the first round of our interview process!

We'd like to invite you to the next stage of the selection process for the {role} position at {company}.

Your next conversation will be with {interviewer} and will last approximately {minutes} minutes.

Schedule your next interview: {link}

Please select a convenient time from the available slots. Once confirmed, we'll share your calendar invitation with the meeting details.

We look forward to speaking with you again.

Best regards,
{sign}`),
  },

  // To the candidate: interview booked. The job description PDF is attached.
  booked: {
    1: T('Interview Confirmation – {role} | {company}', `Hi {first},

Your interview for the {role} position at {company} has been scheduled.

Interview details
- Date & Time: {when}
- Interviewer: {interviewer}
- Duration: {minutes} minutes
- Meeting Link: {join}

Please find the job description attached for your reference.

Kindly review the details and join the meeting at the scheduled time.

If you need to make any changes to your availability, please reply to this email.

Regards,
{sign}`),
    2: T('Interview Confirmation – Next Round | {role} | {company}', `Hi {first},

Your next-round interview for the {role} position at {company} has been confirmed.

Interview details
- Date & Time: {when}
- Interviewer: {interviewer}
- Duration: {minutes} minutes
- Meeting Link: {join}

The job description is attached for your reference.

Please review the details ahead of the discussion and join the meeting at the scheduled time.

If you have any questions or need to reschedule, simply reply to this email.

Regards,
{sign}`),
  },

  // To the interviewer: please approve the suggested times.
  interviewer_request: {
    1: T('Interview Availability – {candidate} | {role}', `Hi {interviewer_first},

We are coordinating the first-round interview for the following candidate and would appreciate your confirmation of availability.

Candidate: {candidate}
Position: {role}
Interview Duration: {minutes} minutes

Proposed time slots:
{slots}

Please review the suggested slots and confirm your availability using the link below.
Review Availability: {app_link}

Once approved, the available slots will be shared with the candidate for scheduling.

Thank you.

Regards,
{sign}`),
    2: T('Next-Round Interview Availability – {candidate} | {role}', `Hi {interviewer_first},

The candidate has progressed to the next stage of the selection process for the {role} position.

We'd like to coordinate the next interview with you.

Candidate: {candidate}
Position: {role}
Interview Duration: {minutes} minutes

Proposed time slots:
{slots}

Please review and confirm your availability here:
Review Availability: {app_link}

Once approved, we'll coordinate the schedule with the candidate and share the meeting invitation.

Thank you for your time.

Regards,
{sign}`),
  },

  // To the interviewer: the candidate picked a time.
  interviewer_booked: {
    1: T('Interview Scheduled – {candidate} | {role}', `Hi {interviewer_first},

The first-round interview has been scheduled. Please find the details below.

Interview details
- Candidate: {candidate}
- Position: {role}
- Date & Time: {when}
- Duration: {minutes} minutes
- Meeting Link: {join}

The candidate has been notified of the scheduled interview.

Please review the candidate's profile ahead of the discussion.

Regards,
{sign}`),
    2: T('Next-Round Interview Scheduled – {candidate} | {role}', `Hi {interviewer_first},

The next-round interview has been scheduled.

Interview details
- Candidate: {candidate}
- Position: {role}
- Date & Time: {when}
- Duration: {minutes} minutes
- Meeting Link: {join}

The candidate has been notified and the interview is confirmed.

Please review the candidate's profile and previous interview feedback before the discussion.

Regards,
{sign}`),
  },
};

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));

/** Fill in one email. `round` (1 or 2) picks the Interview 1 or Interview 2 wording; the decline email ignores it. */
export function renderMail(kind, round, vars) {
  const set = TEMPLATES[kind];
  const t = set.subject ? set : set[round === 2 ? 2 : 1];
  const all = { sign: SIGNATURE, company: 'our company', minutes: 45, ...vars };
  return { subject: fill(t.subject, all), text: fill(t.body, all) };
}
