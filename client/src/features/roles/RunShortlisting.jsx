import { api } from '../../api/endpoints';
import { useAction } from '../../api/hooks';

/** The agent runs by itself after every new application. This button runs it again on demand, for example after editing must-haves. */
export function RunShortlisting({ role }) {
  const run = useAction(() => api.roles.runShortlisting(role.id), {
    success: (r) => `${r.shortlisted} shortlisted, ${r.notEligible} not eligible${r.couldNotRead ? `, ${r.couldNotRead} resume${r.couldNotRead > 1 ? 's' : ''} could not be read` : ''}.`,
  });
  if (role.status !== 'open') return null;
  return <button className="btn" disabled={run.isPending} onClick={() => run.mutate()}>{run.isPending ? 'Reviewing resumes…' : 'Run shortlisting'}</button>;
}
