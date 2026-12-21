import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './endpoints';
import { useToast } from '../components/ui/Toast';

export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => api.roles.list().then((r) => r.roles) });
export const useRole = (id) => useQuery({ queryKey: ['role', id], queryFn: () => api.roles.get(id).then((r) => r.role), enabled: !!id });
export const useRoleApplications = (id) => useQuery({ queryKey: ['applications', 'role', id], queryFn: () => api.roles.applications(id).then((r) => r.applications), enabled: !!id });
export const useApplications = (filters) => useQuery({ queryKey: ['applications', 'all', filters], queryFn: () => api.applications.list(filters).then((r) => r.applications) });
export const useApplication = (id) => useQuery({ queryKey: ['application', id], queryFn: () => api.applications.get(id).then((r) => r.application), enabled: !!id });
export const useApprovals = (enabled = true) => useQuery({ queryKey: ['approvals'], queryFn: () => api.approvals.list().then((r) => r.approvals), enabled });
export const usePendingInterviews = () => useQuery({ queryKey: ['interviews', 'pending'], queryFn: () => api.interviews.pending().then((r) => r.interviews) });
export const useSourcing = (roleId) => useQuery({ queryKey: ['sourcing', roleId], queryFn: () => api.roles.sourcing(roleId), enabled: !!roleId });
export const useAudit = (params) => useQuery({ queryKey: ['audit', params], queryFn: () => api.audit(params).then((r) => r.events) });
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: api.settings });
export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard });
export const useInterviews = (range) => useQuery({ queryKey: ['interviews', range], queryFn: () => api.interviews.list(range).then((r) => r.interviews) });
export const useInterviewers = (round) => useQuery({ queryKey: ['interviewers', round ?? 'any'], queryFn: () => api.team.interviewers(round).then((r) => r.interviewers) });
export const useDesignationNames = () => useQuery({ queryKey: ['designation-names'], queryFn: () => api.team.designations().then((r) => r.designations) });
export const useDesignations = () => useQuery({ queryKey: ['admin', 'designations'], queryFn: () => api.admin.designations().then((r) => r.designations) });
export const useEmployees = () => useQuery({ queryKey: ['admin', 'employees'], queryFn: () => api.admin.employees().then((r) => r.employees) });

/**
 * Wrap any API call as an action: shows a message when it works or fails, then refreshes the data.
 * Data is small, so refreshing every query is simpler and safer than hand-picking keys.
 */
export function useAction(fn, { success } = {}) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data, vars) => {
      qc.invalidateQueries();
      const msg = typeof success === 'function' ? success(data, vars) : success;
      if (msg) (msg.error ? toast.error(msg.error) : toast.success(msg));
    },
    onError: (err) => toast.error(err),
  });
}

/** Run one API call imperatively: toast the result, refresh the data, return the response (or null on failure). */
export function useRun() {
  const qc = useQueryClient();
  const toast = useToast();
  return useCallback(async (fn, success, opts = {}) => {
    try {
      const result = await fn();
      await qc.invalidateQueries();
      if (success) { const msg = typeof success === 'function' ? success(result) : success; if (msg) (msg.error ? toast.error(msg.error) : toast.success(msg)); }
      return result;
    } catch (err) {
      if (opts.onError) opts.onError(err.message || 'Something went wrong.');
      else toast.error(err);
      return null;
    }
  }, [qc, toast]);
}
