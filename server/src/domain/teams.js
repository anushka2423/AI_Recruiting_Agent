/**
 * The company branches a role can be created for. Fixed on purpose: change the list here and in
 * client/src/lib/constants.js (TEAMS). A role stores its branch in `roles.team`; older roles may hold other names.
 */
export const TEAMS = ['allNeurons', 'Pragyaa', 'Agentic AI Institute'];

// Context files are named team-<slug>.md. A branch whose name differs from its file's name is mapped here.
const CONTEXT_FILE = { allneurons: 'allneurons-ai' };

export const teamSlug = (name) => {
  const slug = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return CONTEXT_FILE[slug] || slug;
};
