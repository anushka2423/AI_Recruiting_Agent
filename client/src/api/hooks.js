import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './endpoints';
import { useToast } from '../components/ui/Toast';

export const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => api.roles.list().then((r) => r.roles) });
export const useRole = (id) => useQuery({ queryKey: ['role', id], queryFn: () => api.roles.get(id).then((r) => r.role), enabled: !!id });
export const useRoleApplications = (id) => useQuery({ queryKey: ['applications', 'role', id], queryFn: () => api.roles.applications(id).then((r) => r.applications), enabled: !!id });
export const useApplications = (filters) => useQuery({ queryKey: ['applications', 'all', filters], queryFn: () => api.applications.list(filters).then((r) => r.applications) });
export const useApplication = (id) => useQuery({ queryKey: ['application', id], queryFn: () => api.applications.get(id).then((r) => r.application), enabled: !!id });
export const useApprovals = () => useQuery({ queryKey: ['approvals'], queryFn: () => api.approvals.list().then((r) => r.approvals) });
export const useAudit = (params) => useQuery({ queryKey: ['audit', params], queryFn: () => api.audit(params).then((r) => r.events) });
export const useDiscovery = (roleId) => useQuery({ queryKey: ['discovery', roleId], queryFn: () => api.discovery.get(roleId), enabled: !!roleId });
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: api.settings });
export const useDashboard = () => useQuery({ queryKey: ['dashboard'], queryFn: api.dashboard });
export const useInterviews = (range) => useQuery({ queryKey: ['interviews', range], queryFn: () => api.interviews.list(range).then((r) => r.interviews) });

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
      if (msg) toast(msg);
    },
    onError: (err) => toast(err.message || 'Something went wrong.'),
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
      if (success) toast(typeof success === 'function' ? success(result) : success);
      return result;
    } catch (err) {
      if (opts.onError) opts.onError(err.message || 'Something went wrong.');
      else toast(err.message || 'Something went wrong.');
      return null;
    }
  }, [qc, toast]);
}
