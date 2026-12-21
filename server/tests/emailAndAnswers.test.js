import test from 'node:test';
import assert from 'node:assert/strict';
import { dateProblem, looksLikeNonsense, answerProblems, isAcceptedShortAnswer } from '../src/domain/answerCheck.js';
import { interviewIcs } from '../src/domain/ics.js';
import { renderMail, TEMPLATES } from '../src/domain/mailTemplates.js';
import { screenAnswers } from '../src/agents/screener/answers.js';
import { withAnswerCheck } from '../src/modules/shortlist/shortlist.service.js';
import { checkAnswers } from '../src/domain/questions.js';

const NOW = new Date('2026-03-10T10:00:00Z');

test('a joining date in the past is a problem; a future one is fine', () => {
  assert.match(dateProblem('When can you join?', '2026-03-01', NOW), /past/);
  assert.equal(dateProblem('When can you join?', '2026-03-10', NOW), '');
  assert.equal(dateProblem('When can you join?', '2026-04-15', NOW), '');
  assert.equal(dateProblem('Date of your last promotion', '2024-01-01', NOW), ''); // not a joining question
});

test('plain agreement is accepted; nonsense is not', () => {
  for (const ok of ['ok', 'Okay', 'yes', 'Sure.', 'immediately']) assert.equal(isAcceptedShortAnswer(ok), true, ok);
  for (const bad of ['.', '???', 'asdfgh', 'aaaaaa', 'n/a', 'bcdfgh']) assert.equal(looksLikeNonsense(bad), true, bad);
  for (const good of ['ok', 'I have 3 years of Node.js', 'Two weeks notice']) assert.equal(looksLikeNonsense(good), false, good);
});

test('answerProblems lists only the answers that rule someone out', () => {
  const issues = answerProblems([
    { prompt: 'When can you join?', kind: 'date', answer: '2026-01-01' },
    { prompt: 'Why this role?', kind: 'long', answer: 'ok' },
    { prompt: 'Your stack?', kind: 'short', answer: 'asdfgh' },
  ], NOW);
  assert.deepEqual(issues.map((i) => i.prompt), ['When can you join?', 'Your stack?']);
});

test('the AI only flags answers that are clearly about something else; "ok" never goes to it', async () => {
  const seen = [];
  const callModel = async ({ prompt }) => { seen.push(prompt); return { items: [{ on_topic: false, reason: 'Talks about holidays.' }] }; };
  const r = await screenAnswers([
    { prompt: 'Describe your Node.js work', kind: 'long', answer: 'I love holidays at the beach' },
    { prompt: 'Comfortable with on-call?', kind: 'short', answer: 'ok' },
  ], { callModel });
  assert.equal(r.ok, false);
  assert.equal(r.issues.length, 1);
  assert.match(r.issues[0].problem, /holidays/);
  assert.ok(!seen[0].includes('on-call'));
  const fine = await screenAnswers([{ prompt: 'Comfortable with on-call?', kind: 'short', answer: 'okay' }], { callModel: async () => { throw new Error('not called'); } });
  assert.equal(fine.ok, true);
});

test('bad answers make an otherwise eligible person not eligible, and good ones restore them', () => {
  const base = { eligible: true, score: 80, checks: [{ requirement: 'Node', met: true, evidence: 'x' }] };
  const bad = withAnswerCheck(base, { ok: false, issues: [{ prompt: 'Join?', problem: 'in the past' }] });
  assert.equal(bad.eligible, false);
  assert.match(bad.checks.at(-1).requirement, /Application answers/);
  const again = withAnswerCheck(bad, { ok: true, issues: [] });
  assert.equal(again.eligible, true);
  assert.equal(again.checks.length, 1);
});

test('apply form refuses a joining date from the past with a plain message', () => {
  const q = [{ id: 'a', prompt: 'When can you join?', kind: 'date', required: true, options: [] }];
  assert.throws(() => checkAnswers(q, { a: '2020-01-01' }), (e) => /past/.test(JSON.stringify(e.details)));
});

test('every email renders without leftover placeholders, with its own wording for Interview 1 and 2', () => {
  const vars = { first: 'Asha', candidate: 'Asha Verma', role: 'Dev', company: 'Acme', interviewer: 'Rohan Mehta', interviewer_first: 'Rohan', link: 'L', app_link: 'A', when: 'W', join: 'J', slots: 'S', minutes: 45 };
  for (const kind of Object.keys(TEMPLATES)) {
    const rounds = TEMPLATES[kind].subject ? [1] : [1, 2];
    const seen = rounds.map((r) => renderMail(kind, r, vars));
    for (const m of seen) assert.ok(!/\{\w+\}/.test(m.subject + m.text), `${kind}: ${(m.subject + m.text).match(/\{\w+\}/)}`);
    if (rounds.length === 2) assert.notEqual(seen[0].text, seen[1].text, kind);
  }
});

test('the signature is the HR name and designation', () => {
  assert.match(renderMail('rejection', 1, { first: 'Asha', role: 'Dev', company: 'Acme' }).text, /PARAS SHARMA$/);
});

test('the calendar file has the right start and end in UTC, escaped text and CRLF lines', () => {
  const ics = interviewIcs({ uid: 'abc', title: 'Interview: Dev, Backend', start: '2026-01-06T08:30:00.000Z', minutes: 45, description: 'Line one\nLine two; ok', location: 'https://teams.example/x' });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20260106T083000Z\r\n/);
  assert.match(ics, /DTEND:20260106T091500Z\r\n/);
  assert.match(ics, /SUMMARY:Interview: Dev\\, Backend/);
  assert.match(ics, /DESCRIPTION:Line one\\nLine two\\; ok/);
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75));
});
