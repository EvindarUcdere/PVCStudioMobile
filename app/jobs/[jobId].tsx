import { JobDetailsScreen } from '../../src/features/jobs/screens/JobDetailsScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function JobDetailsRoute() {
  return (
    <ProtectedRoute permission="VIEW_JOBS">
      <JobDetailsScreen />
    </ProtectedRoute>
  );
}
