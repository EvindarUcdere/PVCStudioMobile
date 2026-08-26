import { JobsScreen } from '../../src/features/jobs/screens/JobsScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function JobsRoute() {
  return (
    <ProtectedRoute permission="VIEW_JOBS">
      <JobsScreen />
    </ProtectedRoute>
  );
}
