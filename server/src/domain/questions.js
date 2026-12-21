import { z } from 'zod';
import { AppError } from '../lib/errors.js';
import { hasProtectedTerm } from './fairness.js';
import { dateProblem } from './answerCheck.js';

export const KINDS = ['short', 'long', 'yes_no', 'date'];

/** Older roles may still hold multiple-choice questions; they now read as a short answer. */
export const readQuestions = (list = []) => list.map((x) => (x.kind === 'choice' ? { ...x, kind: 'short', options: [] } : x));
export const MAX_QUESTIONS = 10;

export const questionSchema = z.object({
  id: z.string().max(60).optional(),
  prompt: z.string().trim().min(3, 'A question needs at least a few words.').max(300),
  kind: z.preprocess((k) => (k === 'choice' ? 'short' : k), z.enum(KINDS)),
  required: z.boolean().default(true),
  options: z.array(z.string().trim().min(1).max(80)).max(8).default([]),
});
export const questionsSchema = z.array(questionSchema).max(MAX_QUESTIONS, `Ask at most ${MAX_QUESTIONS} questions.`);

/** Questions must be about the work. Anything that touches a protected characteristic is refused, with the reason. */
export function assertFairQuestions(questions) {
  const bad = questions.find((q) => hasProtectedTerm(q.prompt));
  if (bad) throw new AppError(400, 'unfair_question', `"${bad.prompt}" may refer to a personal characteristic (such as age, gender, marital status or religion). Applicant questions must be about the work, so please rephrase it.`);
}

/** Ready to store: ids filled in, options only where they apply. */
export const normaliseQuestions = (questions, makeId) => questions.map((q) => ({
  id: q.id || makeId(), prompt: q.prompt, kind: q.kind, required: q.required, options: [],
}));

const LIMIT = { short: 300, long: 2000, yes_no: 3, date: 10 };

/**
 * Check an applicant's answers (a map of question id to text) against the role's questions.
 * Returns the snapshot to store: [{ id, prompt, kind, answer }] for every question that was answered.
 */
export function checkAnswers(questions, given = {}) {
  const errors = {};
  const out = [];
  for (const q of readQuestions(questions)) {
    const answer = String(given[q.id] ?? '').trim();
    if (!answer) {
      if (q.required) errors[q.id] = ['Please answer this question.'];
      continue;
    }
    if (q.kind === 'yes_no' && !['Yes', 'No'].includes(answer)) errors[q.id] = ['Please choose Yes or No.'];
    else if (q.kind === 'date' && !(/^\d{4}-\d{2}-\d{2}$/.test(answer) && !Number.isNaN(Date.parse(answer)))) errors[q.id] = ['Please enter a valid date.'];
    else if (q.kind === 'date' && dateProblem(q.prompt, answer)) errors[q.id] = [dateProblem(q.prompt, answer)];
    else if (answer.length > LIMIT[q.kind]) errors[q.id] = [`Please keep this under ${LIMIT[q.kind]} characters.`];
    else out.push({ id: q.id, prompt: q.prompt, kind: q.kind, answer });
  }
  if (Object.keys(errors).length) throw new AppError(400, 'validation_error', 'Please check your answers.', { answers: errors });
  return out;
}
