import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { levelFromYears, experienceText } from '../src/domain/levels.js';
import { checkAnswers, assertFairQuestions, normaliseQuestions, questionsSchema } from '../src/domain/questions.js';
import { suggestMustHaves, suggestQuestions, structureJd, fallbackQuestions } from '../src/agents/roleAssist/index.js';
import { uploadedText } from '../src/modules/jd/jd.upload.js';

const asUser = (req, _res, next) => { req.user = { id: 'u1', label: 'Test', role: 'employee', isAdmin: false }; next(); };
const app = createApp({ authenticate: asUser });
const ID = '00000000-0000-0000-0000-000000000001';

test('level comes from the minimum years, and experience reads well', () => {
  assert.deepEqual([0, 1, 2, 4, 5, 8, 9, 15].map(levelFromYears), ['Junior', 'Junior', 'Mid', 'Mid', 'Senior', 'Senior', 'Lead', 'Lead']);
  assert.equal(experienceText(3, 6), '3-6 years');
  assert.equal(experienceText(5, 5), '5 years');
  assert.equal(experienceText(0, 0), 'Fresher');
  assert.equal(experienceText(null, null), '');
});

test('creating a role needs a branch, a sensible experience range and must-haves', async () => {
  const bad = await request(app).post('/api/roles').send({ title: 'Engineer', branch: 'Nowhere', experienceMin: 5, experienceMax: 2, location: 'Gurugram', mustHaves: 'Node' }).expect(400);
  assert.ok(bad.body.error.details.branch);
  const who = '11111111-1111-4111-8111-111111111111';
  const order = await request(app).post('/api/roles').send({ title: 'Engineer', branch: 'Pragyaa', experienceMin: 5, experienceMax: 2, location: 'Gurugram', mustHaves: 'Node', interviewer1Id: who, interviewer2Id: who }).expect(400);
  assert.ok(order.body.error.details.experienceMax);
  // HR must pick who takes each interview (the same person may take both).
  const noone = await request(app).post('/api/roles').send({ title: 'Engineer', branch: 'Pragyaa', experienceMin: 1, experienceMax: 2, location: 'Gurugram', mustHaves: 'Node' }).expect(400);
  assert.ok(noone.body.error.details.interviewer1Id && noone.body.error.details.interviewer2Id);
});

test('question suggestions and saving validate their input', async () => {
  await request(app).post('/api/roles/suggest-must-haves').send({ title: 'x' }).expect(400);
  await request(app).put(`/api/roles/${ID}/questions`).send({ questions: [{ prompt: 'hi', kind: 'bad_kind', options: [] }] }).expect(400);
  await request(app).put(`/api/roles/${ID}/questions`).send({ questions: Array.from({ length: 11 }, () => ({ prompt: 'A fair question', kind: 'short' })) }).expect(400);
});

test('questions about personal characteristics are refused with the reason', () => {
  assert.throws(() => assertFairQuestions([{ prompt: 'Are you married?', kind: 'yes_no', options: [] }]), (e) => e.code === 'unfair_question');
  assert.throws(() => assertFairQuestions([{ prompt: 'What is your gender?', kind: 'short', options: [] }]), (e) => e.code === 'unfair_question');
  assert.doesNotThrow(() => assertFairQuestions([{ prompt: 'Describe a system you scaled.', kind: 'long', options: [] }]));
});

test('questions are normalised: ids filled in, no options, old multiple-choice reads as short answer', () => {
  const parsed = questionsSchema.parse([{ prompt: 'Notice period?', kind: 'date', options: ['Now', '30 days'] }, { prompt: 'Why us?', kind: 'long', options: ['stray'] }]);
  const rows = normaliseQuestions(parsed, () => 'new-id');
  assert.equal(rows[0].id, 'new-id');
  assert.deepEqual(rows[1].options, []);
  assert.equal(rows[0].required, true);
  assert.deepEqual(rows[0].options, []);
  assert.equal(questionsSchema.parse([{ prompt: 'Old question', kind: 'choice', options: ['a', 'b'] }])[0].kind, 'short');
});

const QS = [
  { id: 'a', prompt: 'Describe your work', kind: 'long', required: true, options: [] },
  { id: 'b', prompt: 'Can you relocate?', kind: 'yes_no', required: true, options: [] },
  { id: 'c', prompt: 'Earliest joining date', kind: 'date', required: false, options: [] },
];
test('answers are checked against the role questions and stored with the question text', () => {
  const ok = checkAnswers(QS, { a: ' Built a pipeline ', b: 'Yes' });
  assert.deepEqual(ok, [{ id: 'a', prompt: 'Describe your work', kind: 'long', answer: 'Built a pipeline' }, { id: 'b', prompt: 'Can you relocate?', kind: 'yes_no', answer: 'Yes' }]);
  assert.throws(() => checkAnswers(QS, { b: 'Yes' }), (e) => Boolean(e.details.answers.a));
  assert.throws(() => checkAnswers(QS, { a: 'x', b: 'Maybe' }), (e) => Boolean(e.details.answers.b));
  assert.throws(() => checkAnswers(QS, { a: 'x', b: 'No', c: 'Never' }), (e) => Boolean(e.details.answers.c));
  assert.equal(checkAnswers(QS, { a: 'x', b: 'No', c: '2026-12-31' }).length, 3);
  assert.deepEqual(checkAnswers([], { anything: 'ignored' }), []);
});

test('the public apply form rejects unreadable answers', async () => {
  const res = await request(createApp()).post(`/api/public/jobs/${ID}/apply`).field('fullName', 'Asha Verma').field('email', 'a@example.org').field('consent', 'true').field('answers', '{oops')
    .attach('resume', Buffer.from('%PDF-1.4'), 'cv.pdf').expect(400);
  assert.ok(res.body.error.details.answers);
});

test('must-have suggestions are cleaned: no repeats, no protected terms, never throws', async () => {
  const fake = async () => ({ suggestions: ['Node.js', 'node.js', 'Young energetic person', ' PostgreSQL ', '', 'Clear communication'] });
  const r = await suggestMustHaves({ title: 'Backend Engineer', experienceMin: 2, experienceMax: 5 }, { callModel: fake });
  assert.deepEqual(r.suggestions, ['Node.js', 'PostgreSQL', 'Clear communication']);
  const down = await suggestMustHaves({ title: 'x', experienceMin: 0, experienceMax: 1 }, { callModel: async () => { throw new Error('down'); } });
  assert.deepEqual(down.suggestions, []);
  assert.ok(down.unavailable);
});

test('question suggestions are filtered, and fall back to a plain set from the must-haves', async () => {
  const role = { title: 'Engineer', location: 'Gurugram', must_haves: 'Node' };
  const fake = async () => ({ questions: [
    { prompt: 'Describe a service you scaled.', kind: 'long', required: true },
    { prompt: 'What is your marital status?', kind: 'short', required: true },
    { prompt: 'Earliest joining date?', kind: 'date', required: true },
    { prompt: 'Which option?', kind: 'choice', required: true, options: ['Now', '30 days'] },
  ] });
  const r = await suggestQuestions({ role, mustHaves: ['Node'] }, { callModel: fake });
  assert.equal(r.source, 'ai');
  assert.deepEqual(r.questions.map((q) => q.prompt), ['Describe a service you scaled.', 'Earliest joining date?', 'Which option?']);
  const f = await suggestQuestions({ role, mustHaves: ['You know Node.js well.'] }, { callModel: async () => { throw new Error('down'); } });
  assert.equal(f.source, 'template');
  assert.ok(f.questions.length >= 4);
  assert.ok(f.questions.some((q) => q.kind === 'yes_no' && /Gurugram/.test(q.prompt)));
  assert.doesNotThrow(() => questionsSchema.parse(fallbackQuestions(role, ['a', 'b', 'c', 'd'])));
});

test('an uploaded job description is sorted into sections, or kept whole when the model is down', async () => {
  const role = { title: 'Engineer', location: 'Gurugram' };
  const text = 'About the role\n\nWe build hiring tools.\n\nYou will own services.';
  const ok = await structureJd({ role, text, filename: 'jd.docx' }, { callModel: async () => ({ headline: 'Engineer | Gurugram', introTitle: 'About', intro: ['We build hiring tools.'], responsibilities: ['Own services'], mustHaves: ['Node'] }) });
  assert.equal(ok.headline, 'Engineer | Gurugram');
  assert.deepEqual(ok.responsibilities, ['Own services']);
  assert.equal(ok.meta.writer, 'uploaded');
  assert.deepEqual(ok.mindset, { intro: '', points: [], closing: [] });
  const down = await structureJd({ role, text, filename: 'jd.docx' }, { callModel: async () => { throw new Error('down'); } });
  assert.deepEqual(down.intro, ['About the role', 'We build hiring tools.', 'You will own services.']);
  assert.equal(down.headline, 'Engineer | Gurugram');
});

test('uploaded text files are read, and unreadable ones are refused with advice', async () => {
  const long = 'Responsibilities: '.padEnd(200, 'build things. ');
  assert.match(await uploadedText({ originalname: 'jd.txt', buffer: Buffer.from(long) }), /^Responsibilities/);
  await assert.rejects(() => uploadedText({ originalname: 'scan.pdf', buffer: Buffer.from('not a pdf') }), (e) => e.code === 'unreadable_file');
});

test('the JD upload route needs a file of the right type', async () => {
  await request(app).post(`/api/roles/${ID}/jd/upload`).expect(400);
  await request(app).post(`/api/roles/${ID}/jd/upload`).attach('file', Buffer.from('x'), 'jd.exe').expect(400);
});
