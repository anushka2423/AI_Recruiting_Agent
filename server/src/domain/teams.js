/** The teams (ventures) of the group, from pragyaa.io/about. Each has a context file: agents/context/team-<slug>.md */
export const TEAMS = ['Consulting', 'LegalGraph AI', 'allNeurons AI', 'AI Education', 'AI Community', 'AI Evaluation'];

export const teamSlug = (name) => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
