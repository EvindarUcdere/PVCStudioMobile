import { WorkshopScreen } from '../src/features/workshop/screens/WorkshopScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function WorkshopRoute() {
  return (
    <ProtectedRoute permission="VIEW_WORKSHOP">
      <WorkshopScreen />
    </ProtectedRoute>
  );
}
