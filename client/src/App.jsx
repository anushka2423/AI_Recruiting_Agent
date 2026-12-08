import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { HomePage } from './features/home/HomePage';
import { RolesPage } from './features/roles/RolesPage';
import { RolePage } from './features/roles/RolePage';
import { NewRolePage } from './features/roles/wizard/NewRolePage';
import { ApprovalsPage } from './features/approvals/ApprovalsPage';
import { CandidatesPage } from './features/candidates/CandidatesPage';
import { InterviewsPage } from './features/interviews/InterviewsPage';
import { HistoryPage } from './features/history/HistoryPage';
import { WorkflowPage } from './features/workflow/WorkflowPage';

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="roles" element={<RolesPage />} />
        <Route path="roles/:roleId" element={<RolePage />} />
        <Route path="new-role" element={<NewRolePage />} />
        <Route path="new-role/:roleId" element={<NewRolePage />} />
        <Route path="approvals" element={<ApprovalsPage />} />
        <Route path="candidates" element={<CandidatesPage />} />
        <Route path="interviews" element={<InterviewsPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="workflow" element={<WorkflowPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
