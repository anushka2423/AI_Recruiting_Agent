import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanKeywords, cleanTerms, hasProtectedTerm } from '../src/domain/fairness.js';

test('protected terms are caught and stripped', () => {
  assert.ok(hasProtectedTerm('young female engineer'));
  assert.ok(!hasProtectedTerm('Python and APIs'));
  assert.deepEqual(cleanTerms(['Engineer', 'young Engineer', 'Software Developer']), ['Engineer', 'Software Developer']);
  assert.equal(cleanKeywords('python married prompts caste data'), 'python prompts data');
});
