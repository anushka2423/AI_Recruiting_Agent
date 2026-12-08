import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { teamSlug } from '../../domain/teams.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'context');
const PER_FILE = 6000;
const TOTAL = 20000;

/**
 * Load the company context library (see agents/context/README.md). Missing folder = no context.
 * Files named team-<slug>.md are about one team: only the file for `team` is loaded, the rest are skipped.
 */
export async function loadContext(dir = DIR, team = '') {
  let names;
  try { names = (await readdir(dir)).filter((n) => n.endsWith('.md') && n.toLowerCase() !== 'readme.md').filter((n) => !n.startsWith('team-') || n === `team-${teamSlug(team)}.md`).sort(); } catch { return []; }
  const files = [];
  let used = 0;
  for (const name of names) {
    const text = (await readFile(path.join(dir, name), 'utf8')).trim().slice(0, PER_FILE);
    if (!text || used + text.length > TOTAL) continue;
    used += text.length;
    files.push({ name, text });
  }
  return files;
}
