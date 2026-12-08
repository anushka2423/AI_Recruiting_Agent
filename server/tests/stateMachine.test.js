import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, STATES, TRANSITIONS, DIRECT_MOVES } from '../src/domain/applicationStates.js';

test('every state has a transition entry and only targets real states', () => {
  for (const s of STATES) {
    assert.ok(s in TRANSITIONS, `${s} missing`);
    for (const t of TRANSITIONS[s]) assert.ok(STATES.includes(t), `${s} -> ${t} is not a state`);
  }
});
test('happy path is allowed', () => {
  const path = ['applied', 'shortlisted', 'round1_scheduled', 'round1_done', 'advanced', 'round2_scheduled', 'handed_to_humans'];
  for (let i = 0; i < path.length - 1; i++) assert.ok(canTransition(path[i], path[i + 1]), `${path[i]} -> ${path[i + 1]}`);
});
test('cannot skip stages', () => {
  assert.equal(canTransition('applied', 'advanced'), false);
  assert.equal(canTransition('shortlisted', 'round1_done'), false);
  assert.equal(canTransition('applied', 'handed_to_humans'), false);
});
test('rejected is terminal except through reopen', () => {
  assert.deepEqual(TRANSITIONS.rejected, []);
});
test('interview and decline steps are not available as plain moves', () => {
  for (const s of ['round1_scheduled', 'round1_done', 'round2_scheduled', 'rejected']) assert.ok(!DIRECT_MOVES.includes(s));
});
