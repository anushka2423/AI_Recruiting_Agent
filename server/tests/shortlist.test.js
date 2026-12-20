import test from 'node:test';
import assert from 'node:assert/strict';
import { planShortlist } from '../src/domain/shortlist.js';
import { screenResume, parseMustHaves, criteriaHash, redact } from '../src/agents/screener/index.js';

let n = 0;
const app = (over = {}) => ({ id: `a${++n}`, state: 'applied', manual: false, on_hold: false, applied_at: `2026-01-${String(n % 28 + 1).padStart(2, '0')}`, shortlist_rank: null, screening: { eligible: true, score: 50 }, ...over });
const states = (apps, size) => Object.fromEntries(planShortlist(apps, size).map((c) => [c.id, c.state]));

test('the best eligible people are shortlisted, up to the limit, in rank order', () => {
  const apps = Array.from({ length: 15 }, (_, i) => app({ id: `p${i}`, screening: { eligible: true, score: 40 + i } }));
  const plan = planShortlist(apps, 10);
  const short = plan.filter((c) => c.state === 'shortlisted');
  assert.equal(short.length, 10);
  assert.equal(short.find((c) => c.rank === 1).id, 'p14');
  assert.ok(!short.some((c) => ['p0', 'p1', 'p2', 'p3', 'p4'].includes(c.id)));
});

test('nobody eligible means nobody is shortlisted; the ineligible go to Not eligible', () => {
  const apps = Array.from({ length: 10 }, () => app({ screening: { eligible: false, score: 90 } }));
  const plan = planShortlist(apps, 10);
  assert.equal(plan.filter((c) => c.state === 'shortlisted').length, 0);
  assert.equal(plan.filter((c) => c.state === 'screened_out').length, 10);
});

test('eligibility beats score: a high score does not rescue a missing must-have', () => {
  const plan = states([app({ id: 'x', screening: { eligible: false, score: 99 } }), app({ id: 'y', screening: { eligible: true, score: 10 } })], 10);
  assert.equal(plan.x, 'screened_out');
  assert.equal(plan.y, 'shortlisted');
});

test('eligible people ranked below the limit stay in Applied', () => {
  const apps = [app({ id: 'a', screening: { eligible: true, score: 90 } }), app({ id: 'b', screening: { eligible: true, score: 80 } }), app({ id: 'c', screening: { eligible: true, score: 70 } })];
  const plan = states(apps, 2);
  assert.deepEqual([plan.a, plan.b, plan.c], ['shortlisted', 'shortlisted', undefined]); // c is already Applied: no change
});

test('a better new applicant takes a slot and the lowest shortlisted goes back to Applied', () => {
  const shortlisted = Array.from({ length: 3 }, (_, i) => app({ id: `s${i}`, state: 'shortlisted', shortlist_rank: i + 1, screening: { eligible: true, score: 90 - i * 10 } }));
  const fresh = app({ id: 'new', screening: { eligible: true, score: 85 } });
  const plan = states([...shortlisted, fresh], 3);
  assert.equal(plan.new, 'shortlisted');
  assert.equal(plan.s2, 'applied'); // score 70, the lowest
  assert.equal(plan.s0, undefined); // still rank 1: nothing to change
});

test('a tie goes to the earlier applicant, so the list does not shuffle', () => {
  const early = app({ id: 'early', applied_at: '2026-01-01', screening: { eligible: true, score: 70 } });
  const late = app({ id: 'late', applied_at: '2026-02-01', screening: { eligible: true, score: 70 } });
  const plan = states([late, early], 1);
  assert.equal(plan.early, 'shortlisted');
  assert.equal(plan.late, undefined);
});

test('people moved by hand, on hold, or not yet scored are left alone; manual shortlists use up slots', () => {
  const apps = [
    app({ id: 'mine', state: 'shortlisted', manual: true, screening: null }),
    app({ id: 'held', on_hold: true, screening: { eligible: false, score: 0 } }),
    app({ id: 'unscored', screening: null }),
    app({ id: 'a', screening: { eligible: true, score: 90 } }),
    app({ id: 'b', screening: { eligible: true, score: 80 } }),
  ];
  const plan = states(apps, 2);
  assert.deepEqual(plan, { a: 'shortlisted' }); // one slot is taken by "mine"
});

test('a shortlisted person who stops being eligible moves to Not eligible', () => {
  const plan = states([app({ id: 'z', state: 'shortlisted', shortlist_rank: 1, screening: { eligible: false, score: 80 } })], 10);
  assert.equal(plan.z, 'screened_out');
});

// ---------- screener ----------

const RESUME = 'Built data pipelines in Python for four years. Wrote SQL reports for finance. Led a team of five.';
const call = (checks, score = 70) => async () => ({ checks, score, summary: 'Solid data work.' });

test('every must-have found with a real quote makes the resume eligible', async () => {
  const r = await screenResume({ resumeText: RESUME, mustHaves: ['Python', 'SQL'] }, {
    callModel: call([{ requirement: 'Python', met: true, evidence: 'data pipelines in Python' }, { requirement: 'SQL', met: true, evidence: 'Wrote SQL reports' }]),
  });
  assert.equal(r.eligible, true);
  assert.equal(r.score, 70);
});

test('one missing must-have makes the resume not eligible', async () => {
  const r = await screenResume({ resumeText: RESUME, mustHaves: ['Python', 'Kubernetes'] }, {
    callModel: call([{ requirement: 'Python', met: true, evidence: 'data pipelines in Python' }, { requirement: 'Kubernetes', met: false, evidence: '' }]),
  });
  assert.equal(r.eligible, false);
  assert.equal(r.checks[1].met, false);
});

test('a "met" claim whose quote is not in the resume is not trusted', async () => {
  const r = await screenResume({ resumeText: RESUME, mustHaves: ['Kubernetes'] }, {
    callModel: call([{ requirement: 'Kubernetes', met: true, evidence: 'ran Kubernetes clusters in production' }]),
  });
  assert.equal(r.eligible, false);
});

test('contact details are removed before the AI sees the resume', async () => {
  let seen = '';
  await screenResume({ resumeText: 'Asha. asha@example.com +91 98765 43210. Python work.', mustHaves: ['Python'] }, {
    callModel: async ({ prompt }) => { seen = prompt; return { checks: [], score: 0, summary: '' }; },
  });
  assert.ok(!/asha@example\.com/.test(seen) && !/98765/.test(seen));
  assert.equal(redact('mail me at a@b.co'), 'mail me at [email]');
});

test('must-haves are split cleanly and the hash changes only when they change', () => {
  assert.deepEqual(parseMustHaves('Python, SQL,\n Python ; Docker'), ['Python', 'SQL', 'Docker']);
  assert.equal(criteriaHash(['Python', 'SQL']), criteriaHash(['python', ' SQL ']));
  assert.notEqual(criteriaHash(['Python']), criteriaHash(['Python', 'SQL']));
});
