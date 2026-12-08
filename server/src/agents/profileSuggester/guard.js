/**
 * Fairness guard (PRD: the agent never uses age, gender, marital status, religion, caste or looks).
 * Searches may only use job-related terms; reasons may only talk about work.
 */
const PROTECTED = /\b(age[ds]?|young|younger|youngest|old(?:er)?|elderly|senior citizen|gender|male|female|man|woman|men|women|girl|boy|married|unmarried|single|marital|religion|religious|hindu|muslim|christian|sikh|jain|buddhist|caste|race|racial|ethnic|ethnicity|pregnan\w*|disab\w*|photo|picture|handsome|beautiful|attractive)\b/i;

export const hasProtectedTerm = (text) => PROTECTED.test(String(text || ''));

/** Drop any search term that refers to a protected attribute. */
export const cleanTerms = (list) => (list || []).map((t) => String(t).trim()).filter((t) => t && !hasProtectedTerm(t));

export function cleanKeywords(text, max = 300) {
  return String(text || '').split(/\s+/).filter((w) => !hasProtectedTerm(w)).join(' ').slice(0, max).trim();
}

export const SAFE_REASON = 'Matches the search on job-related experience. Open the profile to check.';
