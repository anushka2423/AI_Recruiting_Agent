import { request, stream } from './client';

const qs = (params = {}) => {
  const p = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 'All');
  return p.length ? '?' + new URLSearchParams(p).toString() : '';
};

export const api = {
  health: () => request('/health'),
  dashboard: () => request('/dashboard'),
  settings: () => request('/settings'),
  setPaused: (paused) => request('/settings/pause', { method: 'PUT', body: { paused } }),
  discovery: {
    get: (roleId) => request(`/roles/${roleId}/discovery`),
    plan: (roleId) => request(`/roles/${roleId}/discovery/plan`, { method: 'POST' }),
    run: (roleId, query) => request(`/roles/${roleId}/discovery/run`, { method: 'POST', body: query }),
    dismiss: (roleId, id) => request(`/roles/${roleId}/discovery/suggestions/${id}/dismiss`, { method: 'POST' }),
  },

  roles: {
    list: () => request('/roles'),
    get: (id) => request(`/roles/${id}`),
    create: (body) => request('/roles', { method: 'POST', body }),
    writeJd: (id, onEvent) => stream(`/roles/${id}/jd/generate`, onEvent),
    reviseJd: (id, note) => request(`/roles/${id}/jd/revise`, { method: 'POST', body: { note } }),
    updateJd: (versionId, body) => request(`/jd-versions/${versionId}`, { method: 'PUT', body }),
    applications: (id) => request(`/roles/${id}/applications`),
    addResumes: (id, files) => {
      const fd = new FormData();
      [...files].forEach((f) => fd.append('resumes', f));
      return request(`/roles/${id}/applications`, { method: 'POST', formData: fd });
    },
  },

  applications: {
    list: (filters) => request('/applications' + qs(filters)),
    get: (id) => request(`/applications/${id}`),
    resumeUrl: (id) => request(`/applications/${id}/resume-url`),
    move: (id, to, reason) => request(`/applications/${id}/move`, { method: 'POST', body: { to, reason } }),
    decline: (id, reason) => request(`/applications/${id}/decline`, { method: 'POST', body: { reason } }),
    reopen: (id) => request(`/applications/${id}/reopen`, { method: 'POST' }),
    hold: (id) => request(`/applications/${id}/hold`, { method: 'POST' }),
    fillContact: (id) => request(`/applications/${id}/fill-contact`, { method: 'POST' }),
    updateCandidate: (id, body) => request(`/applications/${id}/candidate`, { method: 'PATCH', body }),
    bookInterview: (id, body) => request(`/applications/${id}/interviews`, { method: 'POST', body }),
  },

  interviews: {
    list: (range) => request('/interviews' + qs(range)),
    scorecard: (id, { ratings, notes, recommendation, file }) => {
      const fd = new FormData();
      fd.append('ratings', JSON.stringify(ratings));
      fd.append('notes', notes);
      fd.append('recommendation', recommendation);
      fd.append('transcript', file);
      return request(`/interviews/${id}/scorecard`, { method: 'POST', formData: fd });
    },
    transcriptUrl: (id) => request(`/interviews/${id}/transcript-url`),
  },

  approvals: {
    list: () => request('/approvals'),
    approve: (id) => request(`/approvals/${id}/approve`, { method: 'POST' }),
    reject: (id, note) => request(`/approvals/${id}/reject`, { method: 'POST', body: { note } }),
    approveAll: () => request('/approvals/approve-all', { method: 'POST' }),
  },

  audit: (params) => request('/audit' + qs(params)),
};
