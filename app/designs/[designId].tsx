import { DesignDetailsPlaceholderScreen } from '../../src/features/designs/screens/DesignDetailsPlaceholderScreen';
import { ProtectedRoute } from '../../src/features/access/ProtectedRoute';

export default function DesignDetailsRoute() {
  return (
    <ProtectedRoute permission="VIEW_DESIGNS">
      <DesignDetailsPlaceholderScreen />
    </ProtectedRoute>
  );
}
