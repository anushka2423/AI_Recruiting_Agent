/**
 * Quality gate (PRD FR1.4): deterministic checks that run before a person sees a draft.
 * No model involved, so the result is the same every time and easy to test.
 * Each issue: { code, severity: 'block' | 'flag', message }.
 */

// Wording that tends to put people off or excludes groups. Word-boundary matches, case-insensitive.
const BIASED = [
  ['rockstar', 'Avoid "rockstar": it signals a narrow culture.'],
  ['ninja', 'Avoid "ninja".'],
  ['guru', 'Avoid "guru".'],
  ['young', 'Avoid "young": it points to age.'],
  ['energetic', 'Avoid "energetic": it can point to age.'],
  ['digital native', 'Avoid "digital native": it points to age.'],
  ['recent graduate', 'Avoid "recent graduate" unless the role is a graduate role.'],
  ['fresh graduate', 'Avoid "fresh graduate" unless the role is a graduate role.'],
  ['he or she', 'Use "you" or "they" instead of "he or she".'],
  ['he/she', 'Use "you" or "they" instead of "he/she".'],
  ['salesman', 'Use a gender-neutral title such as "salesperson".'],
  ['manpower', 'Use "people" or "staff" instead of "manpower".'],
  ['chairman', 'Use a gender-neutral term such as "chair".'],
  ['culture fit', 'Avoid "culture fit": describe the behaviours you need instead.'],
  ['native speaker', 'Ask for a language level, not a native speaker.'],
  ['able-bodied', 'Avoid "able-bodied".'],
  ['married', 'Never mention marital status.'],
  ['unmarried', 'Never mention marital status.'],
  ['male candidate', 'Never state a gender.'],
  ['female candidate', 'Never state a gender.'],
];

// The most years of experience that is reasonable to ask for at each level.
const MAX_YEARS = { Junior: 2, Mid: 5, Senior: 10, Lead: 15 };

const allText = (b) => [
  b.headline, b.tagline, b.introTitle, ...(b.intro || []), ...(b.responsibilities || []), ...(b.mustHaves || []), ...(b.goodToHave || []),
  b.mindset?.intro, ...(b.mindset?.points || []), ...(b.mindset?.closing || []),
  ...(b.criteria || []).flatMap((c) => [c.name, c.evidenceSignals]),
].filter(Boolean).join('\n');

export function qualityGate(output, role) {
  const issues = [];
  const add = (code, severity, message) => issues.push({ code, severity, message });
  const criteria = output.criteria || [];
  const weighted = criteria.filter((c) => !c.isKnockout);
  const knockouts = criteria.filter((c) => c.isKnockout);

  // Missing sections
  if (!output.headline?.trim()) add('missing_headline', 'block', 'The headline (title and location) is missing.');
  if (!(output.intro || []).length) add('missing_intro', 'block', 'The introduction under the role heading is empty.');
  if ((output.mindset?.points || []).length < 3) add('missing_mindset', 'block', 'The mindset section needs at least three points.');
  if ((output.responsibilities || []).length < 3) add('few_responsibilities', 'block', 'Add at least three responsibilities.');
  if (!(output.mustHaves || []).length) add('missing_must_haves', 'block', 'The must-haves list is empty.');

  // Criteria (FR1.3)
  if (weighted.length < 5 || weighted.length > 8) add('criteria_count', 'block', `Use 5 to 8 weighted criteria (found ${weighted.length}).`);
  const total = weighted.reduce((s, c) => s + c.weight, 0);
  if (total !== 100) add('weights_total', 'block', `Criterion weights must add up to 100 (they add up to ${total}).`);
  if (weighted.some((c) => c.weight === 0)) add('zero_weight', 'block', 'Every weighted criterion needs a weight above 0.');
  if (!knockouts.length) add('no_knockout', 'flag', 'No knock-out criteria. Add objective ones such as location or notice period, if the brief states them.');
  if (knockouts.some((c) => c.weight !== 0)) add('knockout_weight', 'block', 'Knock-out criteria are pass or fail and must have weight 0.');
  if (criteria.some((c) => !c.evidenceSignals?.trim())) add('missing_signals', 'block', 'Every criterion needs evidence signals.');

  // Biased or exclusionary wording
  const text = allText(output).toLowerCase();
  for (const [term, msg] of BIASED) {
    if (new RegExp(`(^|[^a-z])${term.replace(/[/-]/g, '\\$&')}([^a-z]|$)`).test(text)) add('biased_wording', 'block', msg);
  }

  // Inflated requirements
  // An explicit experience range from the brief wins over the generic cap for the level.
  const cap = role.experience_max != null ? Math.max(role.experience_max, 1) : MAX_YEARS[role.level];
  if (cap) {
    for (const m of text.matchAll(/(\d{1,2})\s*\+?\s*(?:years|yrs)/g)) {
      if (Number(m[1]) > cap) {
        add('inflated_years', 'block', `Asking for ${m[1]}+ years is more than this role asks for (up to ${cap} is reasonable).`);
        break;
      }
    }
  }

  return { issues, blocking: issues.filter((i) => i.severity === 'block') };
}
