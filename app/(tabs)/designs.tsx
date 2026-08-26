import { DesignsScreen } from '../../src/features/designs/screens/DesignsScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function DesignsRoute() {
  return (
    <ProtectedRoute permission="VIEW_DESIGNS">
      <DesignsScreen />
    </ProtectedRoute>
  );
}
