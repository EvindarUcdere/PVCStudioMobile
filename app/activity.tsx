import { ActivityLogsScreen } from '../src/features/activity/screens/ActivityLogsScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function ActivityRoute() {
  return (
    <ProtectedRoute permission="MANAGE_SETTINGS">
      <ActivityLogsScreen />
    </ProtectedRoute>
  );
}
