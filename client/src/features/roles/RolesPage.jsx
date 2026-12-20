import { Link } from 'react-router-dom';
import { useRoles } from '../../api/hooks';
import { PageHead } from '../../components/layout/PageHead';
import { QueryState } from '../../components/ui/Working';
import { useAuth } from '../../auth/AuthContext';
import { RoleCard } from './RoleCard';

export function NewRoleTile() {
  return (
    <Link className="rcard new" to="/new-role">
      <div className="av" style={{ width: 56, height: 56, fontSize: 24 }}>+</div>
      <b>Start a new role</b><span className="meta">Three short steps, from the role brief to the approved job description.</span>
    </Link>
  );
}

export function RolesPage() {
  const q = useRoles();
  const { restricted } = useAuth();
  return (
    <>
      <PageHead over={restricted ? 'Assigned to you' : 'All roles'} title="Roles" lede={restricted ? `${q.data?.length ?? 0} roles with an interview assigned to you.` : `${q.data?.length ?? 0} roles. Open a role to see its job description, candidates and next steps, and to add more resumes at any time.`}>
        {!restricted && <Link className="btn primary" to="/new-role">+ New role</Link>}
      </PageHead>
      <QueryState query={q}>
        {(roles) => <div className="sec rgrid">{roles.map((r, i) => <RoleCard key={r.id} role={r} index={i} />)}{!restricted && <NewRoleTile />}</div>}
      </QueryState>
    </>
  );
}
