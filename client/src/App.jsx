import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { RequireAdmin, RequireAuth } from './auth/guards';
import { LoginPage } from './features/auth/LoginPage';
import { PublicJobPage } from './features/public/PublicJobPage';
import { TeamPage } from './features/admin/TeamPage';
import { HomePage } from './features/home/HomePage';
import { RolesPage } from './features/roles/RolesPage';
import { RolePage } from './features/roles/RolePage';
import { NewRolePage } from './features/roles/wizard/NewRolePage';
import { ApprovalsPage } from './features/approvals/ApprovalsPage';
import { CandidatesPage } from './features/candidates/CandidatesPage';
import { InterviewsPage } from './features/interviews/InterviewsPage';

export default function App() {
  return (
    <Routes>
      {/* Open to everyone */}
      <Route path="login" element={<LoginPage />} />
      <Route path="jobs/:roleId" element={<PublicJobPage />} />

      {/* Signed-in people (admins and employees) */}
      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="roles" element={<RolesPage />} />
          <Route path="roles/:roleId" element={<RolePage />} />
          <Route path="new-role" element={<NewRolePage />} />
          <Route path="new-role/:roleId" element={<NewRolePage />} />
          <Route path="approvals" element={<ApprovalsPage />} />
          <Route path="candidates" element={<CandidatesPage />} />
          <Route path="interviews" element={<InterviewsPage />} />
          {/* History now lives in each role (a tab on the role page); Workflow was removed. */}
          <Route path="history" element={<Navigate to="/roles" replace />} />

          {/* Admins only */}
          <Route element={<RequireAdmin />}>
            <Route path="team" element={<TeamPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
