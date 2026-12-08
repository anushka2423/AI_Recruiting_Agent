import { env } from '../../config/env.js';
import { structured } from '../../modules/ai/ai.service.js';
import { buildCriteria, buildJdBody } from '../../modules/jd/jd.template.js';
import { loadContext } from './context.js';
import { SYSTEM, buildPrompt } from './prompt.js';
import { qualityGate } from './qualityGate.js';
import { jdOutputSchema, submitJdTool } from './schema.js';

/** Cap on model calls per draft: one write plus one repair pass (runaway prevention). */
export const MAX_MODEL_CALLS = 2;

const toCriteriaRows = (list) => list.map((c, i) => ({
  name: c.name, weight: c.weight, evidence_signals: c.evidenceSignals, is_knockout: c.isKnockout, position: i,
}));

/**
 * Write (or rewrite) a job description package for a role.
 *   role:     { title, team, level, location, must_haves }
 *   previous: { body, criteria } when revising
 *   note:     what the hiring team asked to change
 * Returns { body, criteria, meta }. `body.meta` records who wrote it, which context files were used,
 * open questions for the team and any quality issues still left for a person to look at.
 *
 * Never throws for model problems: if Claude is unavailable or keeps returning bad output the
 * deterministic template is used and the meta says so, so the hiring flow is never blocked.
 * `deps` lets tests inject a fake model and context; `deps.onProgress` receives { type: 'partial' | 'status' } events
 * while the draft is being written (used to stream it to the screen).
 */
export async function writeJd({ role, previous, note }, deps = {}) {
  const callModel = deps.callModel || ((args) => structured({ ...args, tool: submitJdTool, maxTokens: 5000 }));
  const progress = deps.onProgress || (() => {});
  const context = deps.context || await loadContext(undefined, role.team);
  const meta = { writer: 'jd-writer', model: env.CLAUDE_MODEL, sources: [], questions: [], issues: [], attempts: 0 };

  let issues = [];
  let last = null;
  let lastIssues = [];
  let lastError = null;
  for (let attempt = 1; attempt <= MAX_MODEL_CALLS; attempt += 1) {
    meta.attempts = attempt;
    if (attempt > 1) progress({ type: 'status', message: 'Improving the draft after the quality check…' });
    try {
      const raw = await callModel({
        system: SYSTEM,
        prompt: buildPrompt({ role, context, previous: previous && { ...previous.body, meta: undefined }, note, issues, company: env.COMPANY_NAME }),
        onPartial: (partial) => progress({ type: 'partial', attempt, partial }),
      });
      progress({ type: 'status', message: 'Checking the draft…' });
      const parsed = jdOutputSchema.safeParse(raw);
      if (!parsed.success) {
        console.error(`[jd-writer] attempt ${attempt} output rejected: ${parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
        issues = [{ code: 'bad_output', severity: 'block', message: `The output did not match the required shape: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` }];
        lastError = new Error('invalid model output');
        continue;
      }
      last = parsed.data;
      lastError = null;
      const gate = qualityGate(last, role);
      issues = gate.issues;
      lastIssues = gate.issues;
      if (!gate.blocking.length) break;
    } catch (err) {
      lastError = err;
      console.error(`[jd-writer] model call failed: ${String(err.message).replace(/sk-[\w-]+/g, 'sk-…').slice(0, 300)}`);
      break; // a failing connection is not fixed by asking again straight away
    }
  }

  if (!last) {
    return templateFallback(role, meta, lastError?.code === 'claude_not_configured' ? 'Claude is not configured' : 'The JD Writer was unavailable, so a standard template was used');
  }

  const { criteria, questions, sourcesUsed, ...body } = last;
  const known = new Set(context.map((f) => f.name));
  meta.sources = sourcesUsed.filter((s) => known.has(s)); // only files that really exist
  meta.questions = questions;
  meta.issues = lastIssues;
  return { body: { ...body, meta }, criteria: toCriteriaRows(criteria), meta };
}

function templateFallback(role, meta, reason) {
  const body = buildJdBody(role);
  const rows = buildCriteria(role);
  // The template copies the brief word for word, so it gets the same quality gate: a person sees what is wrong.
  const gate = qualityGate({ ...body, criteria: rows.map((c) => ({ name: c.name, weight: c.weight, evidenceSignals: c.evidence_signals, isKnockout: c.is_knockout })) }, role);
  const out = { ...meta, writer: 'template', model: null, fallbackReason: reason, issues: gate.issues };
  return { body: { ...body, meta: out }, criteria: rows, meta: out };
}
