import { z } from 'zod';

const text = (max) => z.string().trim().min(1).max(max);

/** What the model must return (also used to validate it: model output is never trusted). */
export const jdOutputSchema = z.object({
  headline: text(160),
  tagline: z.string().trim().max(200).optional(),
  introTitle: text(160),
  intro: z.array(text(700)).min(1).max(8),
  responsibilities: z.array(text(350)).min(3).max(10),
  mustHaves: z.array(text(350)).min(1).max(10),
  goodToHave: z.array(text(350)).max(8).default([]),
  mindset: z.object({
    intro: text(250),
    points: z.array(text(250)).min(3).max(8),
    closing: z.array(text(400)).max(3).default([]),
  }),
  criteria: z.array(z.object({
    name: text(120),
    weight: z.number().int().min(0).max(100),
    evidenceSignals: text(300),
    isKnockout: z.boolean(),
  })).min(2).max(14),
  // Extra questions or sources are trimmed rather than failing the whole draft.
  questions: z.array(text(300)).default([]).transform((a) => a.slice(0, 5)),
  sourcesUsed: z.array(text(120)).default([]).transform((a) => a.slice(0, 10)),
});

/** JSON schema for the single tool the model is forced to call. */
const strings = (description) => ({ type: 'array', items: { type: 'string' }, description });

export const submitJdTool = {
  name: 'submit_jd',
  description: 'Submit the finished job description package. Call this exactly once.',
  input_schema: {
    type: 'object',
    required: ['headline', 'introTitle', 'intro', 'responsibilities', 'mustHaves', 'mindset', 'criteria'],
    properties: {
      headline: { type: 'string', description: 'First line: the job title, a dash or bar, and the location. e.g. "Accounts Lead | Mumbai".' },
      tagline: { type: 'string', description: 'Second line: company name (only if given), work mode and place. Leave out anything not in the brief.' },
      introTitle: { type: 'string', description: 'A question heading such as "What Is an Accounts Lead at <Company>?" (no company name if none was given).' },
      intro: strings('3 to 8 short paragraphs under the intro heading: what the role is, what makes it different, who it is for. One paragraph per item.'),
      responsibilities: strings('"What You Will Do": 3 to 10 outcomes the person will own, each starting with a verb.'),
      mustHaves: strings('"Must-Have": requirements written as "You…" sentences, taken from the brief.'),
      goodToHave: strings('"Good to Have": extras that help but are not required. Empty if the brief gives nothing to base them on.'),
      mindset: {
        type: 'object',
        description: '"The Mindset We Hire For" section.',
        required: ['intro', 'points'],
        properties: {
          intro: { type: 'string', description: 'One or two lines leading into the list, ending with "We want people who:" or similar.' },
          points: strings('3 to 8 short behaviours, each completing "people who…".'),
          closing: strings('0 to 3 closing lines about the role and the seat.'),
        },
      },
      criteria: {
        type: 'array',
        description: '5 to 8 weighted screening criteria (weights add up to exactly 100, isKnockout false) plus objective knock-outs (weight 0, isKnockout true).',
        items: {
          type: 'object',
          required: ['name', 'weight', 'evidenceSignals', 'isKnockout'],
          properties: {
            name: { type: 'string' },
            weight: { type: 'integer', minimum: 0, maximum: 100 },
            evidenceSignals: { type: 'string', description: 'What in a resume or interview would show this.' },
            isKnockout: { type: 'boolean' },
          },
        },
      },
      questions: strings('Questions for the hiring team about anything missing or unclear in the brief. Empty if none.'),
      sourcesUsed: strings('Names of the company context files you relied on. Empty if none.'),
    },
  },
};
