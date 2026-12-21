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
  roles: {
    list: () => request('/roles'),
    get: (id) => request(`/roles/${id}`),
    create: (body) => request('/roles', { method: 'POST', body }),
    sourcing: (id) => request(`/roles/${id}/sourcing`),
    loadSourcing: (id) => request(`/roles/${id}/sourcing/load`, { method: 'POST' }),
    screenSourcing: (id) => request(`/roles/${id}/sourcing/screen`, { method: 'POST' }),
    runShortlisting: (id) => request(`/roles/${id}/shortlist/run`, { method: 'POST' }),
    setApplicationsOpen: (id, open) => request(`/roles/${id}/applications`, { method: 'PUT', body: { open } }),
    suggestMustHaves: (body) => request('/roles/suggest-must-haves', { method: 'POST', body }),
    uploadJd: (id, file) => {
      const fd = new FormData();
      fd.append('file', file);
      return request(`/roles/${id}/jd/upload`, { method: 'POST', formData: fd });
    },
    saveQuestions: (id, questions) => request(`/roles/${id}/questions`, { method: 'PUT', body: { questions } }),
    suggestQuestions: (id) => request(`/roles/${id}/questions/suggest`, { method: 'POST' }),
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
    remove: (id) => request(`/applications/${id}`, { method: 'DELETE' }),
    reopen: (id) => request(`/applications/${id}/reopen`, { method: 'POST' }),
    hold: (id) => request(`/applications/${id}/hold`, { method: 'POST' }),
    fillContact: (id) => request(`/applications/${id}/fill-contact`, { method: 'POST' }),
    updateCandidate: (id, body) => request(`/applications/${id}/candidate`, { method: 'PATCH', body }),
    bookInterview: (id, body) => request(`/applications/${id}/interviews`, { method: 'POST', body }),
  },

  interviews: {
    list: (range) => request('/interviews' + qs(range)),
    pending: () => request('/interviews?pending=1'),
    respond: (id, body) => request(`/interviews/${id}/respond`, { method: 'POST', body }),
    aiDecide: (id, file) => {
      const fd = new FormData();
      if (file) fd.append('transcript', file);
      return request(`/interviews/${id}/ai-decision`, { method: 'POST', formData: fd });
    },
    scorecard: (id, { ratings, notes, recommendation, file }) => {
      const fd = new FormData();
      fd.append('ratings', JSON.stringify(ratings));
      fd.append('notes', notes);
      fd.append('recommendation', recommendation);
      if (file) fd.append('transcript', file);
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

  auth: {
    login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
    me: () => request('/auth/me'),
    logout: () => request('/auth/logout', { method: 'POST' }),
    changePassword: (currentPassword, newPassword) => request('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
  },

  team: {
    interviewers: (round) => request(`/team/interviewers${round ? `?round=${round}` : ''}`),
    designations: () => request('/team/designations'),
  },

  // Admin only (the server enforces it; the screens are also hidden from employees).
  admin: {
    designations: () => request('/admin/designations'),
    createDesignation: (name) => request('/admin/designations', { method: 'POST', body: { name } }),
    renameDesignation: (id, name) => request(`/admin/designations/${id}`, { method: 'PATCH', body: { name } }),
    deleteDesignation: (id) => request(`/admin/designations/${id}`, { method: 'DELETE' }),
    employees: () => request('/admin/employees'),
    createEmployee: (body) => request('/admin/employees', { method: 'POST', body }),
    updateEmployee: (id, body) => request(`/admin/employees/${id}`, { method: 'PATCH', body }),
    resetPassword: (id, password) => request(`/admin/employees/${id}/password`, { method: 'POST', body: { password } }),
  },

  // Open to everyone: the candidate's interview link, the public job page and the apply form.
  schedule: {
    get: (token) => request(`/public/schedule/${token}`),
    choose: (token, slot) => request(`/public/schedule/${token}`, { method: 'POST', body: { slot } }),
  },
  publicJobs: {
    get: (id) => request(`/public/jobs/${id}`),
    apply: (id, { fullName, email, phone, coverNote, consent, website, answers, source, file }) => {
      const fd = new FormData();
      fd.append('fullName', fullName);
      fd.append('email', email);
      fd.append('phone', phone || '');
      fd.append('coverNote', coverNote || '');
      fd.append('consent', consent ? 'true' : 'false');
      fd.append('website', website || '');
      fd.append('answers', JSON.stringify(answers || {}));
      if (source) fd.append('source', source);
      fd.append('resume', file);
      return request(`/public/jobs/${id}/apply`, { method: 'POST', formData: fd });
    },
  },
};
