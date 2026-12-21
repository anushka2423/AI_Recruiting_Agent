import { execFileSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { toUser } from '../src/middleware/auth.js';
import { canApprove, isAllowedForInterviewer, isRestricted } from '../src/domain/access.js';
import { overlaps, proposeSlots } from '../src/domain/slots.js';
import { decideInterview } from '../src/agents/interviewDecider/index.js';
import { decisionSource, needsApproval } from '../src/modules/interviews/interviews.service.js';
import { sampleBatch } from '../src/modules/sourcing/sample.js';
import { TARGET_ELIGIBLE, PAGE, MAX_ROUNDS, loadMore } from '../src/modules/sourcing/sourcing.service.js';

const as = (user) => (req, _res, next) => { req.user = user; next(); };
const profile = (app_role, approval_access = false) => ({ id: 'p1', full_name: 'Ira Interviewer', email: 'ira@example.org', app_role, approval_access, interview_levels: [1], designation: null });
const ID = '00000000-0000-0000-0000-000000000001';

test('access levels: interviewer, interviewer with approval access, employee, admin', () => {
  const plain = toUser(profile('interviewer'));
  const approver = toUser(profile('interviewer', true));
  assert.deepEqual([plain.restricted, plain.canApprove], [true, false]);
  assert.deepEqual([approver.restricted, approver.canApprove], [false, true]);
  assert.equal(isRestricted(plain), true);
  assert.equal(canApprove(toUser(profile('employee'))), true);
  assert.equal(canApprove(toUser(profile('admin'))), true);
  assert.equal(canApprove(plain), false);
});

test('a restricted interviewer can reach only the routes for their own interviews', () => {
  const ok = [['GET', '/roles'], ['GET', `/roles/${ID}`], ['GET', `/applications/${ID}`], ['GET', `/applications/${ID}/resume-url`], ['GET', '/interviews'],
    ['POST', `/interviews/${ID}/scorecard`], ['POST', `/interviews/${ID}/respond`], ['POST', `/interviews/${ID}/ai-decision`], ['GET', '/auth/me']];
  for (const [m, p] of ok) assert.equal(isAllowedForInterviewer(m, p), true, `${m} ${p}`);
  const no = [['GET', '/approvals'], ['POST', `/approvals/${ID}/approve`], ['GET', `/roles/${ID}/applications`], ['GET', `/roles/${ID}/sourcing`], ['POST', `/roles/${ID}/sourcing/load`],
    ['POST', `/applications/${ID}/move`], ['POST', `/applications/${ID}/interviews`], ['GET', '/applications'], ['GET', '/dashboard'], ['GET', '/audit'], ['GET', '/admin/employees'], ['GET', '/team/interviewers'], ['PUT', `/roles/${ID}/questions`]];
  for (const [m, p] of no) assert.equal(isAllowedForInterviewer(m, p), false, `${m} ${p}`);
});

test('the server turns a restricted interviewer away from everything else, before any database call', async () => {
  const app = createApp({ authenticate: as(toUser(profile('interviewer'))) });
  for (const [m, p] of [['get', '/api/approvals'], ['get', '/api/applications'], ['get', '/api/dashboard'], ['get', `/api/roles/${ID}/sourcing`], ['post', `/api/approvals/${ID}/approve`], ['post', '/api/approvals/approve-all']]) {
    const res = await request(app)[m](p).send({}).expect(403);
    assert.equal(res.body.error.code, 'not_for_interviewers', p);
  }
});

test('an interviewer with approval access is not blocked by the interviewer rules', async () => {
  const app = createApp({ authenticate: as(toUser(profile('interviewer', true))) });
  const res = await request(app).get('/api/health').expect(200); // public route; the point is the next line does not 403
  assert.equal(res.body.status, 'ok');
  const dash = await request(app).get('/api/dashboard');
  assert.notEqual(dash.status, 403);
});

test('slots: 45 minutes, from the next day, nearest weekdays, spread across 2pm to 8pm, no clashes', () => {
  const now = new Date('2026-01-02T05:00:00Z'); // a Friday, 10:30 in India
  const slots = proposeSlots({ now, count: 3 });
  assert.equal(slots.length, 3);
  const local = (s) => new Date(new Date(s).getTime() + 330 * 60_000);
  for (const s of slots) {
    const d = local(s);
    const m = d.getUTCHours() * 60 + d.getUTCMinutes();
    assert.ok(![0, 6].includes(d.getUTCDay()), 'weekday');
    assert.ok(m >= 14 * 60 && m + 45 <= 20 * 60, 'inside 2pm to 8pm');
  }
  assert.deepEqual(slots.map((s) => local(s).getUTCDate()), [5, 5, 5], 'Saturday skipped: all three on Monday, the nearest day');
  assert.equal(new Set(slots.map((s) => local(s).getUTCHours())).size, 3, 'early, middle and late in the window');
  // Booking on the Friday evening: the next day (Saturday) is a weekend, so Monday is first. Booking Monday: Tuesday is first.
  assert.equal(local(proposeSlots({ now: new Date('2026-01-05T05:00:00Z'), count: 1 })[0]).getUTCDate(), 6);
  const busy = [slots[0], { start: slots[1], end: new Date(new Date(slots[1]).getTime() + 3600_000).toISOString() }];
  const sameDay = proposeSlots({ now, count: 3, busy });
  assert.deepEqual(sameDay.map((s) => local(s).getUTCDate()), [5, 5, 5], 'still all on Monday while it has three free times');
  const full = [{ start: slots[0], end: new Date(new Date(slots[0]).getTime() + 6 * 3600_000).toISOString() }]; // Monday is booked solid
  assert.ok(proposeSlots({ now, count: 3, busy: full }).every((s) => local(s).getUTCDate() === 6), 'Monday full: Tuesday gives all three');
  const again = proposeSlots({ now, count: 3, busy });
  assert.ok(again.every((s) => !overlaps(s, busy)), 'never over a busy time');
  assert.ok(overlaps(slots[1], busy) && !overlaps(slots[2], busy));
});

test('who decided, and what needs approval', () => {
  const interviewer = { role: 'interviewer' };
  assert.equal(decisionSource(interviewer, null, 'advance'), 'interviewer');
  assert.equal(decisionSource({ role: 'employee' }, null, 'reject'), 'human');
  const ai = { decision: 'advance' };
  assert.equal(decisionSource(interviewer, ai, 'advance'), 'ai');
  assert.equal(decisionSource(interviewer, ai, 'reject'), 'human'); // a person changed the AI's answer
  assert.equal(needsApproval(null, 'advance'), true);
  assert.equal(needsApproval(null, 'reject'), false); // an interviewer's "do not move ahead" is final at once
  assert.equal(needsApproval(ai, 'reject'), true);   // with the AI involved, both outcomes wait for approval
  assert.equal(needsApproval(ai, 'advance', 2), false); // the second interview's decision is final at once
  assert.equal(needsApproval(null, 'advance', 2), false);
});

test('the AI decision is checked and kept free of protected terms', async () => {
  const good = await decideInterview({ jobDescription: 'Backend engineer', transcript: 'Candidate explained indexing in depth. '.repeat(10) }, {
    callModel: async ({ prompt }) => { assert.match(prompt, /<job_description>/); return { decision: 'advance', reasoning: 'Strong grasp of databases.', strengths: ['Indexing'], concerns: [] }; },
  });
  assert.equal(good.decision, 'advance');
  const biased = await decideInterview({ jobDescription: 'x', transcript: 'y' }, { callModel: async () => ({ decision: 'reject', reasoning: 'Too old for this team.', strengths: [], concerns: [] }) });
  assert.doesNotMatch(biased.reasoning, /old/i);
  await assert.rejects(decideInterview({ jobDescription: 'x', transcript: 'y' }, { callModel: async () => ({ decision: 'maybe', reasoning: '' }) }));
});

test('sample profiles: 5 per source, repeatable, marked as samples, new ones each call', () => {
  const role = { id: 'r1', title: 'Data Engineer', must_haves: 'Python, SQL, Airflow', experience_min: 3, experience_max: 6 };
  const a = sampleBatch({ source: 'linkedin', role, offset: 0, limit: 5 });
  assert.equal(a.length, 5);
  assert.deepEqual(a, sampleBatch({ source: 'linkedin', role, offset: 0, limit: 5 }));
  const b = sampleBatch({ source: 'linkedin', role, offset: 5, limit: 5 });
  assert.equal(new Set([...a, ...b].map((p) => p.externalId)).size, 10);
  assert.ok(a.every((p) => p.isSample && p.experienceYears >= 3 && p.experienceYears <= 6));
});

test('loadMore needs the database (exported and callable)', () => assert.equal(typeof loadMore, 'function'));

import { buildInput, mapItem } from '../src/modules/sourcing/apify.js';

test('Apify input is filled from the role and results are mapped whatever the actor calls its fields', () => {
  const input = buildInput('linkedin', { query: 'Data "Engineer" SQL', location: 'Pune', limit: 12 }, ''); // '' = the built-in default, whatever server/.env says
  assert.deepEqual(input, { searchQuery: 'Data "Engineer" SQL', location: 'Pune', maxItems: 12 });
  const p = mapItem({ publicIdentifier: 'asha-v', firstName: 'Asha', lastName: 'Verma', headline: 'Data Engineer', location: { text: 'Pune' }, skills: [{ name: 'SQL' }, 'Python'], url: 'https://linkedin.com/in/asha-v', totalExperience: '5 Years' });
  assert.equal(p.fullName, 'Asha Verma');
  assert.equal(p.location, 'Pune');
  assert.deepEqual(p.skills, ['SQL', 'Python']);
  assert.equal(p.experienceYears, 5);
  assert.equal(p.isSample, false);
  assert.equal(mapItem({ headline: 'no name' }), null);
});

test('calendar: busy times come from Microsoft Graph and the chosen slot is created as a busy event', () => {
  // env is read once at start-up, so run the check in a fresh process with fetch stubbed
  const script = `
    const calls = [];
    globalThis.fetch = async (url, init = {}) => {
      calls.push([url, init.method || 'GET', init.body ? String(init.body) : '']);
      const ok = (json) => ({ ok: true, status: 200, json: async () => json });
      if (String(url).includes('/oauth2/v2.0/token')) return ok({ access_token: 'tok', expires_in: 3600 });
      if (String(url).endsWith('/calendar/getSchedule')) return ok({ value: [{ scheduleItems: [
        { status: 'busy', start: { dateTime: '2026-01-05T09:00:00.0000000' }, end: { dateTime: '2026-01-05T10:00:00.0000000' } },
        { status: 'free', start: { dateTime: '2026-01-05T11:00:00.0000000' }, end: { dateTime: '2026-01-05T12:00:00.0000000' } }] }] });
      if (String(url).endsWith('/events')) return ok({ id: 'EV1' });
      return { ok: false, status: 404, json: async () => ({}) };
    };
    const cal = await import('./src/lib/calendar.js');
    const b = await cal.busyTimes('a@x.com', '2026-01-05T00:00:00Z', '2026-01-06T00:00:00Z');
    const l = await cal.lockSlot('a@x.com', { subject: 'S', start: '2026-01-05T09:00:00Z', end: '2026-01-05T09:45:00Z' });
    console.log(JSON.stringify({ configured: cal.calendarConfigured, busy: b.busy, id: l.id, event: JSON.parse(calls.at(-1)[2]) }));`;
  const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, AZURE_TENANT_ID: 't', AZURE_CLIENT_ID: 'c', AZURE_CLIENT_SECRET: 's' }, cwd: new URL('..', import.meta.url).pathname }).toString().trim().split('\n').pop());
  assert.equal(out.configured, true);
  assert.deepEqual(out.busy, [{ start: '2026-01-05T09:00:00.000Z', end: '2026-01-05T10:00:00.000Z' }]);
  assert.equal(out.id, 'EV1');
  assert.equal(out.event.showAs, 'busy');
});

test('apify: the harvestapi LinkedIn result shape is read', () => {
  const item = { id: 'ACoAA1', publicIdentifier: 'a-b', linkedinUrl: 'https://www.linkedin.com/in/a-b', firstName: 'Asha', lastName: 'Rao', headline: 'Backend Engineer', location: { linkedinText: 'Pune, Maharashtra, India', parsed: { text: 'Pune, MH, India', city: 'Pune' } }, topSkills: 'Node.js • PostgreSQL', about: 'Builds APIs.' };
  const p = mapItem(item);
  assert.equal(p.fullName, 'Asha Rao');
  assert.equal(p.location, 'Pune, Maharashtra, India');
  assert.deepEqual(p.skills, ['Node.js', 'PostgreSQL']);
  assert.equal(p.profileUrl, 'https://www.linkedin.com/in/a-b');
});

import { rankProfiles } from '../src/modules/sourcing/sourcing.service.js';

test('found profiles: eligible first, ranked by score; not eligible and unchecked after', () => {
  const mk = (id, screening, createdAt = '2026-01-01') => ({ id, screening, createdAt });
  const out = rankProfiles([mk('no', { eligible: false, score: 99 }), mk('new', null), mk('b', { eligible: true, score: 60 }), mk('a', { eligible: true, score: 80 })]);
  assert.deepEqual(out.map((p) => p.id), ['a', 'b', 'new', 'no']);
  assert.deepEqual(out.map((p) => p.rank), [1, 2, null, null]);
});

test('apify: an Indeed resume is anonymous - named by its job title, no link, years from its first job, readable text', () => {
  const p = mapItem({ resumeType: 'INDEED_RESUME', name: 'Lead Software Engineer', currentTitle: 'Lead Software Engineer', currentCompany: 'Acme', location: 'Austin, TX',
    experiences: [{ title: 'Lead Software Engineer', company: 'Acme', fromDate: '2019-01', years: '2019 - 2024' }], educationText: "Bachelor's degree, State University", skills: ['Node.js', 'SQL'], credentials: ['AWS Certification'] });
  assert.equal(p.fullName, 'Lead Software Engineer (Indeed resume)');
  assert.equal(p.profileUrl, null);
  assert.ok(p.experienceYears >= 6);
  assert.match(p.profileText, /Skills: Node\.js, SQL/);
  assert.match(p.profileText, /at Acme/);
  assert.match(p.externalId, /^[0-9a-f]{20}$/);
  assert.ok(!p.profileText.includes('Indeed resume'), 'the text the screener reads has no name');
});

test('apify: a LinkedIn Full-mode profile gives the screener its work history and education, still without the name', () => {
  const p = mapItem({ id: 'ACoAA2', linkedinUrl: 'https://www.linkedin.com/in/x', firstName: 'Ravi', lastName: 'Kumar', headline: 'Backend Engineer', location: { linkedinText: 'Pune, India' },
    experience: [{ position: 'Senior Engineer', companyName: 'Acme', duration: '3 yrs', description: 'Built Node.js APIs\n\nand queues', startDate: { year: 2021, text: 'Jan 2021' }, endDate: { text: 'Present' } }],
    education: [{ schoolName: 'IIT Madras', degree: 'B.Tech', fieldOfStudy: 'Computer Science' }], skills: [{ name: 'Node.js' }, { name: 'PostgreSQL' }] });
  assert.equal(p.fullName, 'Ravi Kumar');
  assert.ok(p.experienceYears >= 4);
  assert.match(p.profileText, /Senior Engineer at Acme 3 yrs: Built Node\.js APIs and queues/);
  assert.match(p.profileText, /Education: B\.Tech Computer Science at IIT Madras/);
  assert.match(p.profileText, /Skills: Node\.js, PostgreSQL/);
  assert.ok(!/Ravi|Kumar/.test(p.profileText));
});

test('apify: the example LinkedIn and Indeed inputs fill in, and an empty location is left out', () => {
  const li = '{"profileScraperMode":"Full","searchQuery":"{{query}}","locations":["{{location}}"],"maxItems":{{limit}}}';
  assert.deepEqual(buildInput('linkedin', { query: 'Node SQL', location: 'Pune', limit: 10 }, li), { profileScraperMode: 'Full', searchQuery: 'Node SQL', locations: ['Pune'], maxItems: 10 });
  assert.deepEqual(buildInput('linkedin', { query: 'Node', location: '', limit: 10 }, li), { profileScraperMode: 'Full', searchQuery: 'Node', maxItems: 10 });
  const ind = '{"startUrls":[{"url":"https://resumes.indeed.com/search?q={{queryUrl}}&l={{locationUrl}}"}],"maxItems":{{limit}}}';
  assert.equal(buildInput('indeed', { query: 'Data Engineer SQL', location: 'New York, NY', limit: 5 }, ind).startUrls[0].url, 'https://resumes.indeed.com/search?q=Data%20Engineer%20SQL&l=New%20York%2C%20NY');
});

test('apify: a data-slayer LinkedIn People Search result is read (title at company, profile link, summary)', () => {
  const p = mapItem({ full_name: 'Dario Morelli', first_name: 'Dario', last_name: 'Morelli', title: 'Vice President of Engineering', company: 'NETSOL Technologies Inc.', location: 'London, England, United Kingdom',
    profile_url: 'https://www.linkedin.com/in/dario-morelli', summary: 'Engineering leader focused on platforms.', tenure_years: 3 });
  assert.equal(p.fullName, 'Dario Morelli');
  assert.equal(p.headline, 'Vice President of Engineering at NETSOL Technologies Inc.');
  assert.equal(p.location, 'London, England, United Kingdom');
  assert.equal(p.profileUrl, 'https://www.linkedin.com/in/dario-morelli');
  assert.equal(p.externalId, 'https://www.linkedin.com/in/dario-morelli');
  assert.equal(p.experienceYears, null, 'tenure is time in the current job, not total experience');
  assert.deepEqual(buildInput('linkedin', { query: 'Node SQL', location: 'Pune', limit: 10 }, '{"keywords":"{{query}}","location":["{{location}}"],"max_results":{{limit}}}'), { keywords: 'Node SQL', location: ['Pune'], max_results: 10 });
});

import { eligibilityCriteria } from '../src/agents/screener/criteria.js';
import { parseMustHaves } from '../src/agents/screener/index.js';

const MUSTS = `• You have solid coding skills in Python or JavaScript, and you can show work you built with them.
• You know SQL and the basics of data modeling, such as how to structure tables so data stays clean and useful.
• You can talk clearly with technical and non-technical customers, and explain a problem without losing them.
• You take tasks from start to finish. You follow up, test your work and close the loop instead of waiting to be told.
• You have around 1-3 years of experience in software, data or a similar hands-on role.`;

test('a one-line comma list of must-haves is split into its items', () => {
  assert.deepEqual(parseMustHaves('Solid Python or JavaScript coding skills, SQL and basic data modeling, Clear talk with technical and non-technical customers, Ownership of tasks from start to finish'),
    ['Solid Python or JavaScript coding skills', 'SQL and basic data modeling', 'Clear talk with technical and non-technical customers', 'Ownership of tasks from start to finish']);
  assert.equal(parseMustHaves('You have solid coding skills in Python or JavaScript, and you can show work you built with them.').length, 1);
});

test('eligibility uses the technical must-haves only; communication and customer handling are left for the interview', async () => {
  assert.equal(parseMustHaves(MUSTS).length, 5, 'sentences with commas are not cut up');
  const c = await eligibilityCriteria({ title: 'Solutions Engineer', must_haves: MUSTS }, { callModel: true }); // callModel: the AI is off, the words decide
  assert.equal(c.basis, 'technical');
  assert.equal(c.criteria.length, 3);
  assert.match(c.criteria.join('|'), /Python or JavaScript/);
  assert.match(c.criteria.join('|'), /SQL/);
  assert.match(c.criteria.join('|'), /1-3 years/);
  assert.equal(c.interview.length, 2);
  assert.match(c.interview.join('|'), /customers/);
});

test('when no must-have can be shown on a profile, eligibility is role fit and the experience range', async () => {
  const c = await eligibilityCriteria({ title: 'Support Lead', experience_min: 2, experience_max: 5, must_haves: 'Strong communication, Handles customers calmly, Takes ownership' }, { callModel: true });
  assert.equal(c.basis, 'role_fit');
  assert.deepEqual(c.interview.length, 3);
  assert.match(c.criteria[0], /relevant to a Support Lead role/);
  assert.match(c.criteria[1], /2-5 years/);
});

test('the AI classification wins over the words when it is given', async () => {
  const c = await eligibilityCriteria({ title: 'X', must_haves: 'Python\nCustomer empathy' }, { classify: () => ['profile', 'profile'] });
  assert.equal(c.criteria.length, 2);
});

test('a paged actor input gets the next page number', () => {
  const t = '{"searchQuery":"{{query}}","startPage":{{page}},"takePages":1,"maxItems":{{limit}}}';
  assert.deepEqual(buildInput('linkedin', { query: 'Eng', location: '', limit: 25, page: 3 }, t), { searchQuery: 'Eng', startPage: 3, takePages: 1, maxItems: 25 });
  assert.equal(TARGET_ELIGIBLE, 10); assert.equal(PAGE, 25); assert.equal(MAX_ROUNDS, 4);
});

import { heuristicKind } from '../src/agents/screener/criteria.js';
test('named skills are profile matters and soft wording is an interview matter, by the words alone', () => {
  for (const t of ['Solid Python or JavaScript coding skills', 'SQL and basic data modeling', '1-3 years of experience']) assert.equal(heuristicKind(t), 'profile');
  for (const t of ['Clear talk with technical and non-technical customers', 'Ownership of tasks from start to finish']) assert.equal(heuristicKind(t), 'interview');
});
