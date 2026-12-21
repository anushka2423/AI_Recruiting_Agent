/**
 * Checks an applicant's answers to the role's questions, for two jobs:
 *  - at apply time, dates that cannot be right (a joining date in the past) are refused so the person can fix them;
 *  - at screening time, answers that are nonsense or about something else make the person not eligible.
 * Plain agreement such as "ok", "okay" or "yes" is a fine answer and never counts against anyone.
 * Pure functions, so the rules are easy to test. The AI relevance check lives in agents/screener/answers.js.
 */

/** Questions about when someone can start. For these, a date in the past is wrong. */
export const isJoinQuestion = (prompt) => /\b(join|joining|start|starting|available|availability|notice|begin|onboard)\b/i.test(prompt || '');

const todayIso = (now = new Date()) => now.toISOString().slice(0, 10);

/** Returns a plain-words problem with a date answer, or '' when it is fine. `now` lets tests fix the date. */
export function dateProblem(prompt, answer, now = new Date()) {
  const t = Date.parse(answer);
  if (Number.isNaN(t)) return 'That is not a valid date.';
  if (isJoinQuestion(prompt) && answer < todayIso(now)) return 'The date you gave is in the past. Please give a date from today onwards.';
  if (t > now.getTime() + 5 * 366 * 86_400_000) return 'That date is too far away. Please check it.';
  return '';
}

/** Short replies that simply agree or answer. They are accepted as they are. */
const ACCEPTED = /^(ok(ay)?|yes|yeah|yep|sure|fine|alright|all right|agreed|definitely|absolutely|no|nope|none|nil|immediately|immediate|asap|can join (immediately|asap))\W*$/i;
export const isAcceptedShortAnswer = (text) => ACCEPTED.test(String(text).trim());

/** True for text that is clearly not a real answer: no letters, one repeated character, keyboard mashing, "n/a". */
export function looksLikeNonsense(text) {
  const t = String(text).trim();
  if (isAcceptedShortAnswer(t)) return false;
  const letters = t.replace(/[^\p{L}\p{N}]/gu, '');
  if (!letters) return true; // only punctuation
  if (/^(n\/?a|na|nil|none|nothing|idk|dont know|don't know|not sure|test|testing|abc|xyz|asdf|qwerty|blah|lorem ipsum)\W*$/i.test(t) && !/^(nil|none)$/i.test(t)) return true;
  if (/^(.)\1{3,}$/i.test(letters)) return true; // aaaaa
  if (letters.length >= 5 && new Set(letters.toLowerCase()).size <= 2) return true; // ababab
  if (/\b(?:asdf|qwer|zxcv|hjkl|sdfg|dfgh)\w*/i.test(t) && t.split(/\s+/).length <= 3) return true; // keyboard mashing
  if (letters.length >= 6 && !/[aeiouy]/i.test(letters) && !/\d/.test(letters)) return true; // no vowels at all: "bcdfgh"
  return false;
}

/**
 * Deterministic part of the screening check. `answers` is the stored snapshot: [{ prompt, kind, answer }].
 * Returns [{ prompt, problem }] for every answer that rules the person out. Optional questions left empty are not stored,
 * so they never appear here.
 */
export function answerProblems(answers = [], now = new Date()) {
  const out = [];
  for (const a of answers) {
    if (a.kind === 'date') {
      const problem = dateProblem(a.prompt, a.answer, now);
      if (problem) out.push({ prompt: a.prompt, problem });
    } else if (a.kind === 'short' || a.kind === 'long') {
      if (looksLikeNonsense(a.answer)) out.push({ prompt: a.prompt, problem: 'The answer is not a real answer to the question.' });
    }
  }
  return out;
}
