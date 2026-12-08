import test from 'node:test';
import assert from 'node:assert/strict';
import { nameFromFilename, safeFilename } from '../src/utils/names.js';

test('derives a readable name from a resume file name', () => {
  assert.equal(nameFromFilename('Resume_Nisha_Rao.pdf'), 'Nisha Rao');
  assert.equal(nameFromFilename('imran-qureshi-CV-final.docx'), 'Imran Qureshi');
  assert.equal(nameFromFilename('resume.pdf'), 'Applicant');
});
test('makes storage-safe file names', () => {
  assert.equal(safeFilename('My CV (1).pdf'), 'My_CV_1_.pdf');
});
