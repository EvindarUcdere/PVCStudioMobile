import { RecycleBinScreen } from '../src/features/settings/screens/RecycleBinScreen';
import { ProtectedRoute } from '../src/features/access/ProtectedRoute';

export default function RecycleBinRoute() {
  return (
    <ProtectedRoute permission="MANAGE_SETTINGS">
      <RecycleBinScreen />
    </ProtectedRoute>
  );
}
