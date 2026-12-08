export const AGENT_LABEL = 'JD Writer';

/** Audit entry for a draft written by the JD Writer: records what it used so the decision can be explained. */
export function draftEvent(role, version, meta) {
  const by = meta.writer === 'template' ? 'a standard template' : AGENT_LABEL;
  return {
    action: `Drafted the job description for ${role.title} (version ${version.version}) using ${by}`,
    reason: meta.fallbackReason || 'Draft ready for review',
    entityType: 'jd_version', entityId: version.id, roleId: role.id,
    agent: { label: meta.writer === 'template' ? 'Template' : AGENT_LABEL },
    details: { writer: meta.writer, model: meta.model, sources: meta.sources, questions: meta.questions.length, issues: meta.issues.map((i) => i.code), attempts: meta.attempts },
  };
}
